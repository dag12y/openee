type SourceElement = HTMLInputElement | HTMLSelectElement;

interface ControlGroupEntry {
  id: string;
  kind: "control";
  label: string;
  group: string;
  unit: string;
  primary: SourceElement;
  companionRange?: HTMLInputElement;
  companionNumber?: HTMLInputElement;
}

interface SegmentedOptionEntry {
  id: string;
  kind: "segmented";
  label: string;
  group: string;
  buttons: HTMLButtonElement[];
}

interface ActionButtonEntry {
  id: string;
  kind: "action";
  label: string;
  group: string;
  button: HTMLButtonElement;
}

type DrawerEntry = ControlGroupEntry | SegmentedOptionEntry | ActionButtonEntry;

interface MirrorBinding {
  entry: DrawerEntry;
  row: HTMLElement;
  searchKey: string;
  syncFromSource: (nextEntry?: DrawerEntry) => void;
}

interface CardAssignment {
  card: HTMLElement;
  title: string;
  entries: DrawerEntry[];
}

export interface ParamsDrawerController {
  setInApp: (inApp: boolean, labTitle?: string) => void;
  refresh: () => void;
  close: () => void;
  dispose: () => void;
}

const SKIP_INPUT_TYPES = new Set(["hidden", "submit", "button", "reset", "file", "image"]);
const PARAM_HIDDEN_CLASS = "openee-param-hidden";
const SIM_CARD_CLASS = "openee-sim-card";
const VISUAL_CARD_CLASS = "openee-visual-card";
const SHELL_CLASS = "openee-sim-shell";
const SHELL_HAS_TAG_CLASS = "has-params-tag";
const CARD_TAG_CLASS = "params-card-tag";
const CARD_TAG_INNER_CLASS = "params-card-tag-inner";

function hasReactOwner(el: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur) {
    for (const key of Object.keys(cur)) {
      if (key.startsWith("__reactFiber$") || key.startsWith("__reactProps$") || key.startsWith("__reactContainer$")) {
        return true;
      }
    }
    cur = cur.parentElement;
  }
  return false;
}

const elementIdMap = new WeakMap<Element, number>();
let nextElementId = 1;

function getStableElementId(el: Element): number {
  let id = elementIdMap.get(el);
  if (id === undefined) {
    id = nextElementId++;
    elementIdMap.set(el, id);
  }
  return id;
}

function parseFiniteNum(raw: string | undefined | null): number | null {
  if (!raw || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function decimalsOf(n: number): number {
  const s = String(n);
  const expIdx = s.indexOf("e-");
  if (expIdx >= 0) return Number(s.slice(expIdx + 2)) || 0;
  const dotIdx = s.indexOf(".");
  return dotIdx >= 0 ? s.length - dotIdx - 1 : 0;
}

function resolveRangeStepAttr(rangeEl: HTMLInputElement): string {
  const s = rangeEl.step?.trim();
  return s && s.length > 0 ? s : "1";
}

function resolveNumericStepValue(rangeEl: HTMLInputElement | null, numEl: HTMLInputElement | null): number {
  const rawStep =
    (rangeEl?.step && rangeEl.step !== "any" ? rangeEl.step : "") ||
    (numEl?.step && numEl.step !== "any" ? numEl.step : "");
  const parsed = parseFiniteNum(rawStep);
  if (parsed !== null && parsed > 0) return parsed;
  if (rangeEl) {
    const min = parseFiniteNum(rangeEl.min) ?? 0;
    const max = parseFiniteNum(rangeEl.max) ?? 100;
    const span = Math.abs(max - min);
    if (span > 0 && span <= 2) return 0.05;
    if (span > 2 && span <= 10 && (!Number.isInteger(min) || !Number.isInteger(max))) return 0.1;
    return 1;
  }
  const cur = parseFiniteNum(numEl?.value);
  if (cur !== null && !Number.isInteger(cur)) return 0.1;
  return 1;
}

function updateRangeFill(rangeEl: HTMLInputElement): void {
  const min = parseFiniteNum(rangeEl.min) ?? 0;
  const max = parseFiniteNum(rangeEl.max) ?? 100;
  const val = parseFiniteNum(rangeEl.value) ?? min;
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  rangeEl.style.setProperty("--range-pct", `${pct.toFixed(2)}%`);
}

export function setNativeValue(el: SourceElement, value: string | boolean): void {
  const tracker = (el as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
    const prevChecked = String(el.checked);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")?.set;
    if (setter) setter.call(el, Boolean(value));
    else el.checked = Boolean(value);
    if (tracker && prevChecked !== String(el.checked)) {
      tracker.setValue(prevChecked);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (el instanceof HTMLSelectElement) {
    const prevVal = el.value;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    if (setter) setter.call(el, String(value));
    else el.value = String(value);
    if (tracker && prevVal !== el.value) {
      tracker.setValue(prevVal);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const prevVal = el.value;
  const strVal = String(value);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setter) setter.call(el, strVal);
  else el.value = strVal;
  if (tracker && prevVal !== el.value) {
    tracker.setValue(prevVal);
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function cleanText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").replace(/[:：]\s*$/, "").trim();
}

function cleanElementText(container: Element | null | undefined): string {
  if (!container) return "";
  const clone = container.cloneNode(true) as Element;
  for (const rm of clone.querySelectorAll(
    `.katex-mathml, input, select, textarea, small, .error, .field-meta, svg, button, .${CARD_TAG_CLASS}`,
  )) {
    rm.remove();
  }
  return cleanText(clone.textContent);
}

function extractLabelWithoutInputs(container: Element): string {
  return cleanElementText(container);
}

function resolveGroupTitle(el: Element, root: HTMLElement): string {
  let cur: Element | null = el.parentElement;
  while (cur && cur !== root) {
    if (cur.tagName === "DETAILS") {
      const summary = cur.querySelector(":scope > summary");
      const txt = cleanElementText(summary);
      if (txt) return txt;
    }
    if (
      cur.tagName === "SECTION" ||
      cur.tagName === "FORM" ||
      cur.tagName === "ASIDE" ||
      cur.classList.contains("panel") ||
      cur.classList.contains("rounded-xl") ||
      cur.classList.contains("rounded-2xl") ||
      cur.classList.contains("rounded-lg")
    ) {
      const heading = cur.querySelector(
        ":scope > h2, :scope > h3, :scope > h4, :scope > div > h2, :scope > div > h3, :scope > div > h4, :scope > div > div > h2, :scope > div > div > h3",
      );
      const txt = cleanElementText(heading);
      if (txt) return txt;
    }
    cur = cur.parentElement;
  }
  return "Parameters";
}

function resolveCardTitle(card: HTMLElement, fallback: string): string {
  const heading = card.querySelector(
    ":scope > figcaption strong, :scope > h2, :scope > h3, :scope > h4, :scope > div > h2, :scope > div > h3, :scope > div > h4, :scope > div > div > h2, :scope > div > div > h3, :scope > div > div > h4, .s3-card-head h2, .s3-card-head h3",
  );
  const txt = cleanElementText(heading);
  if (txt) return txt;
  return fallback;
}

function resolveUnit(el: SourceElement): string {
  const field = el.closest(".field");
  if (field) {
    const meta = cleanText(field.querySelector(".field-meta")?.textContent);
    if (meta) return meta.split("·")[0]?.trim() ?? "";
  }
  return "";
}

function resolveControlLabel(el: SourceElement, root: HTMLElement): string {
  const aria = cleanText(el.getAttribute("aria-label"));
  if (aria && !aria.endsWith("quick adjustment")) return aria;

  if (el.id) {
    const explicit = root.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (explicit) {
      const txt = extractLabelWithoutInputs(explicit);
      if (txt) return txt;
    }
  }

  const wrappingLabel = el.closest("label");
  if (wrappingLabel) {
    const txt = extractLabelWithoutInputs(wrappingLabel);
    if (txt) return txt;
  }

  // Common Tailwind/React pattern: <div><div><span>Label</span><span>Value</span></div><input .../></div>
  const parent = el.parentElement;
  if (parent) {
    const prev = el.previousElementSibling;
    if (prev) {
      const firstSpan = prev.querySelector("span:first-child, label") ?? prev;
      const txt = cleanElementText(firstSpan);
      if (txt && txt.length <= 64) return txt;
    }
    const headerRow = parent.querySelector(":scope > div:first-child");
    if (headerRow && headerRow !== el) {
      const firstSpan = headerRow.querySelector("span:first-child, label") ?? headerRow;
      const txt = cleanElementText(firstSpan);
      if (txt && txt.length <= 64) return txt;
    }
    const gp = parent.parentElement;
    if (gp) {
      const gpPrev = parent.previousElementSibling;
      if (gpPrev && gpPrev.tagName !== "INPUT" && gpPrev.tagName !== "SELECT") {
        const txt = cleanElementText(gpPrev.querySelector("span:first-child, label") ?? gpPrev);
        if (txt && txt.length <= 64) return txt;
      }
    }
  }

  if (aria) return aria.replace(/\s*quick adjustment$/i, "").trim();
  const nameOrPlaceholder = cleanText(el.getAttribute("placeholder") || el.getAttribute("name"));
  if (nameOrPlaceholder) return nameOrPlaceholder;
  return el instanceof HTMLSelectElement ? "Option" : "Variable";
}

function isEditableControlEligible(el: SourceElement): boolean {
  if (el.disabled) return false;
  if (el.closest("[hidden], [aria-hidden='true']")) return false;
  if (el instanceof HTMLInputElement && SKIP_INPUT_TYPES.has(el.type)) return false;
  if (
    el.closest(
      `.catalog-search-box, .openee-loading-lab, .openee-nav-select-wrap, .cs-shell, .scientific-plot, .desmos-plot, .${CARD_TAG_CLASS}`,
    )
  ) {
    return false;
  }
  const aria = el.getAttribute("aria-label") ?? "";
  if (aria.endsWith("inspect position") || aria === "Cursor playback speed") return false;
  if (!el.closest(`.${PARAM_HIDDEN_CLASS}`)) {
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }
  return true;
}

function isSimulationSvg(svg: SVGElement): boolean {
  if (svg.classList.contains("lucide")) return false;
  if (svg.classList.contains("w-full")) return true;
  const wAttr = Number(svg.getAttribute("width"));
  const hAttr = Number(svg.getAttribute("height"));
  if ((Number.isFinite(wAttr) && wAttr >= 60) || (Number.isFinite(hAttr) && hAttr >= 60)) {
    return true;
  }
  const vb = svg.getAttribute("viewBox");
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && (parts[2]! >= 60 || parts[3]! >= 60)) return true;
  }
  return false;
}

function hasProtectedContent(el: Element, root: HTMLElement): boolean {
  if (
    el === root ||
    el.id === "content" ||
    el.classList.contains("openee-workbench") ||
    el.classList.contains("openee-react-host") ||
    el.classList.contains("s3-section") ||
    el.classList.contains("workspace") ||
    el.classList.contains("results") ||
    el.classList.contains("catalog-page") ||
    el.classList.contains("arch-frame")
  ) {
    return true;
  }

  if (
    el.matches(
      "canvas, .scientific-plot, .desmos-plot, .s3-region-canvas, .s3-epi-canvas, .s3-latex-panel, .s3-dual-grid, .s3-tabs, .openee-tabs, .module-pager, .openee-nav-select, .openee-nav-select-wrap, .openee-lab-heading, .openee-lab-heading-controls, .openee-playback-group, .plot-controls, .s3-seg-tabs, .cs-shell, .cs-palette, .cs-palette-rail, .cs-center-col, .cs-right-rail, .cs-right-rail-collapsed, .cs-topbar, .cs-outputs-panel, .cs-param-drawer, .cs-modal, nav",
    )
  ) {
    return true;
  }

  if (
    el.querySelector(
      "canvas, .scientific-plot, .desmos-plot, .s3-region-canvas, .s3-epi-canvas, .s3-latex-panel, .s3-dual-grid, .s3-tabs, .openee-tabs, .module-pager, .openee-nav-select, .openee-nav-select-wrap, .openee-lab-heading-controls, .openee-playback-group, .plot-controls, .s3-seg-tabs, .cs-palette, .cs-palette-rail, .cs-center-col, .cs-right-rail, .cs-right-rail-collapsed, .cs-topbar, .cs-outputs-panel",
    )
  ) {
    return true;
  }

  if (el.querySelector("[title*='Camera'], [title*='3D Tour']")) {
    return true;
  }

  const svgs = el.querySelectorAll("svg");
  for (const svg of svgs) {
    if (isSimulationSvg(svg)) return true;
  }

  return false;
}

function syncHiddenParamContainers(root: HTMLElement): HTMLElement[] {
  for (const old of Array.from(root.querySelectorAll<HTMLElement>(`.${PARAM_HIDDEN_CLASS}`))) {
    old.classList.remove(PARAM_HIDDEN_CLASS);
  }

  const raw = Array.from(root.querySelectorAll<SourceElement>("input, select"));
  const targetContainers = new Set<HTMLElement>();

  for (const el of raw) {
    if (el.disabled) continue;
    if (el.closest("[hidden], [aria-hidden='true']")) continue;
    if (el instanceof HTMLInputElement && SKIP_INPUT_TYPES.has(el.type)) continue;
    if (
      el.closest(
        ".catalog-search-box, .openee-loading-lab, .openee-nav-select-wrap, .cs-shell, .scientific-plot, .desmos-plot",
      )
    ) {
      continue;
    }

    const detailsEl = el.closest("details.sampling-settings");
    if (detailsEl && !(detailsEl as HTMLDetailsElement).open) {
      (detailsEl as HTMLDetailsElement).open = true;
    }

    let best: HTMLElement | null = null;
    let cur: HTMLElement | null = el.parentElement;
    while (cur && cur !== root) {
      if (hasProtectedContent(cur, root)) break;
      best = cur;
      cur = cur.parentElement;
    }

    if (best) {
      targetContainers.add(best);
    }
  }

  const chosen: HTMLElement[] = [];
  for (const candidate of targetContainers) {
    let hasHiddenAncestor = false;
    let p = candidate.parentElement;
    while (p && p !== root) {
      if (targetContainers.has(p)) {
        hasHiddenAncestor = true;
        break;
      }
      p = p.parentElement;
    }
    if (!hasHiddenAncestor) {
      candidate.classList.add(PARAM_HIDDEN_CLASS);
      chosen.push(candidate);
    }
  }

  return chosen;
}

function hasVisibleSimulationVisual(el: Element): boolean {
  if (el.matches("figure.scientific-plot, figure.desmos-plot")) {
    return !el.hasAttribute("hidden");
  }
  const canvases = el.querySelectorAll("canvas");
  for (const c of canvases) {
    if (!c.closest(`[hidden], .${PARAM_HIDDEN_CLASS}`)) return true;
  }
  const svgs = el.querySelectorAll("svg");
  for (const svg of svgs) {
    if (!svg.closest(`[hidden], .${PARAM_HIDDEN_CLASS}`) && isSimulationSvg(svg)) return true;
  }
  if (el.querySelector(".s3-epi-canvas, .s3-region-canvas")) return true;
  return false;
}

function isExplicitPlotCard(el: Element): boolean {
  return el.matches("figure.scientific-plot, figure.desmos-plot, .s3-side-card, .s3-epicycles-card, .s3-phasor-card");
}

function hasCardHeading(el: Element): boolean {
  return Boolean(
    el.querySelector(
      ":scope > figcaption, :scope > h2, :scope > h3, :scope > h4, :scope > div > h2, :scope > div > h3, :scope > div > h4, :scope > div > div > h2, :scope > div > div > h3, .s3-card-head h2, .s3-card-head h3",
    ),
  );
}

function findSimulationCards(root: HTMLElement): HTMLElement[] {
  const selector = [
    "figure.scientific-plot",
    "figure.desmos-plot",
    ".s3-side-card",
    ".s3-epicycles-card",
    ".s3-phasor-card",
    "section.panel",
    "div.panel",
    "[class*='bg-[var(--panel)]'][class*='rounded']",
    "[class*='rounded-xl'][class*='border']",
    "[class*='rounded-2xl'][class*='border']",
    "[data-sim-card]",
  ].join(", ");

  const rawSet = new Set<HTMLElement>(Array.from(root.querySelectorAll<HTMLElement>(selector)));

  // Also ensure any Three.js / WebGL canvas container without `border` class is considered
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>("canvas")) {
    if (canvas.closest(`.cs-shell, .scientific-plot, .desmos-plot, .${PARAM_HIDDEN_CLASS}, [hidden]`)) continue;
    const cardWrap = canvas.closest<HTMLElement>(
      "figure, section, [class*='rounded-xl'], [class*='rounded-2xl'], [class*='rounded-lg']",
    );
    if (cardWrap && root.contains(cardWrap) && cardWrap !== root) {
      rawSet.add(cardWrap);
    }
  }

  const eligible = Array.from(rawSet).filter(el => {
    if (el === root || el.classList.contains(SHELL_CLASS)) return false;
    if (
      el.closest(
        `.${PARAM_HIDDEN_CLASS}, [hidden], [aria-hidden='true'], .catalog-page, .cs-shell, .params-dock, .openee-module-nav, .openee-tabs, .s3-tabs, .openee-playback-group, .openee-lab-heading, nav, .panel.model`,
      )
    ) {
      return false;
    }
    if (!hasVisibleSimulationVisual(el)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 180 && rect.height >= 90;
  });

  // Step 1: Drop untitled layout wrappers whose descendant candidates represent standalone cards
  const withoutWrappers = eligible.filter(el => {
    if (isExplicitPlotCard(el) || el.matches("[data-sim-card]")) return true;
    const childCards = eligible.filter(other => other !== el && el.contains(other));
    if (childCards.length === 0) return true;

    const ownsDirectHiddenParams = Array.from(el.querySelectorAll<HTMLElement>(`.${PARAM_HIDDEN_CLASS}`)).some(
      hc => !childCards.some(cc => cc.contains(hc)),
    );
    if (ownsDirectHiddenParams) return true;

    // A card with its own explicit heading (e.g. section.panel.traces, JointDistTab Card 2, Signal Card wrapping SignalPlot) stays as one card
    if (hasCardHeading(el)) return true;

    const distinctChildren = childCards.filter(
      child => !childCards.some(other => other !== child && other.contains(child)),
    );
    if (distinctChildren.length === 1 && isExplicitPlotCard(distinctChildren[0]!)) {
      // Pure untitled wrapper around a single explicit plot card (e.g. wavePlotPanel -> seriesPlot.root)
      return false;
    }

    const hasExplicitChild = childCards.some(isExplicitPlotCard);
    const titledChildren = childCards.filter(hasCardHeading);
    if (hasExplicitChild || titledChildren.length >= 2) return false;
    return true;
  });

  // Step 2: Enforce strict ancestor-descendant disjointness so one card NEVER receives two tags
  const disjointCards = withoutWrappers.filter(el => {
    const hasKeptAncestor = withoutWrappers.some(other => other !== el && other.contains(el));
    return !hasKeptAncestor;
  });

  // Step 3: Sort in natural DOM order and drop any remaining spatially overlapping sub-cards
  disjointCards.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const finalCards: HTMLElement[] = [];
  for (const el of disjointCards) {
    const r = el.getBoundingClientRect();
    const area = Math.max(1, r.width * r.height);
    const coveredByKept = finalCards.some(kept => {
      const kr = kept.getBoundingClientRect();
      const ix = Math.max(0, Math.min(r.right, kr.right) - Math.max(r.left, kr.left));
      const iy = Math.max(0, Math.min(r.bottom, kr.bottom) - Math.max(r.top, kr.top));
      return (ix * iy) / area >= 0.65;
    });
    if (!coveredByKept) {
      finalCards.push(el);
    }
  }

  return finalCards;
}

function isButtonSelected(btn: HTMLButtonElement): boolean {
  if (btn.getAttribute("aria-selected") === "true" || btn.getAttribute("aria-pressed") === "true") {
    return true;
  }
  const cls = btn.className;
  if (
    /\b(active|is-active)\b/.test(cls) ||
    cls.includes("bg-[var(--action)]") ||
    cls.includes("border-[var(--action)]") ||
    cls.includes("bg-slate-900") ||
    cls.includes("bg-[#0F172A]") ||
    cls.includes("bg-[#C6FF33]") ||
    cls.includes("bg-[var(--panel)]")
  ) {
    return true;
  }
  return false;
}

function resolveButtonGroupLabel(groupEl: HTMLElement): string {
  const prev = groupEl.previousElementSibling;
  if (prev) {
    const txt = cleanElementText(prev);
    if (txt && txt.length <= 56) return txt;
  }
  const parent = groupEl.parentElement;
  if (parent) {
    const header = parent.querySelector(":scope > label, :scope > span, :scope > div:first-child");
    if (header && header !== groupEl) {
      const txt = cleanElementText(header);
      if (txt && txt.length <= 56) return txt;
    }
  }
  return "Mode / Preset";
}

function collectControls(root: HTMLElement, hiddenContainers: HTMLElement[]): DrawerEntry[] {
  const raw = Array.from(root.querySelectorAll<SourceElement>("input, select")).filter(isEditableControlEligible);
  const consumed = new Set<SourceElement>();
  const entries: DrawerEntry[] = [];
  const consumedButtons = new Set<HTMLButtonElement>();

  for (let i = 0; i < raw.length; i++) {
    const el = raw[i]!;
    if (consumed.has(el)) continue;

    const fieldWrap = el.closest(".field");
    if (fieldWrap && el instanceof HTMLInputElement && (el.type === "number" || el.type === "range")) {
      const siblingInputs = Array.from(fieldWrap.querySelectorAll<HTMLInputElement>("input"));
      const numInput = siblingInputs.find(x => x.type === "number" && !consumed.has(x));
      const rangeInput = siblingInputs.find(x => x.type === "range" && !consumed.has(x));
      if (numInput && rangeInput) {
        consumed.add(numInput);
        consumed.add(rangeInput);
        entries.push({
          id: `ctrl-${entries.length}`,
          kind: "control",
          label: resolveControlLabel(numInput, root),
          group: resolveGroupTitle(numInput, root),
          unit: resolveUnit(numInput),
          primary: numInput,
          companionRange: rangeInput,
          companionNumber: numInput,
        });
        continue;
      }
    }

    consumed.add(el);
    entries.push({
      id: `ctrl-${entries.length}`,
      kind: "control",
      label: resolveControlLabel(el, root),
      group: resolveGroupTitle(el, root),
      unit: resolveUnit(el),
      primary: el,
    });
  }

  for (const container of hiddenContainers) {
    if (container.closest("[hidden], [aria-hidden='true']")) continue;

    const allDivs = [container, ...Array.from(container.querySelectorAll<HTMLElement>("div"))];
    for (const box of allDivs) {
      if (box.closest(".s3-keypad, [hidden], [aria-hidden='true']")) continue;
      const directBtns = Array.from(box.children).filter(
        (c): c is HTMLButtonElement =>
          c instanceof HTMLButtonElement &&
          !c.disabled &&
          !c.hidden &&
          !c.classList.contains("s3-clear-btn") &&
          !consumedButtons.has(c),
      );
      if (directBtns.length >= 2 && directBtns.length <= 14) {
        const usable = directBtns.filter(b => {
          const t = cleanElementText(b);
          return t.length >= 1 && t.length <= 40;
        });
        if (usable.length >= 2) {
          for (const b of usable) consumedButtons.add(b);
          const groupTitle = resolveGroupTitle(box, root);
          entries.push({
            id: `seg-${entries.length}`,
            kind: "segmented",
            label: resolveButtonGroupLabel(box),
            group: groupTitle,
            buttons: usable,
          });
        }
      }
    }

    const remainingBtns = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).filter(b => {
      if (consumedButtons.has(b) || b.disabled || b.hidden) return false;
      if (b.closest(".s3-keypad, [hidden], [aria-hidden='true']")) return false;
      if (b.classList.contains("s3-clear-btn") || b.classList.contains("s3-keypad-toggle")) return false;
      const txt = cleanElementText(b);
      return txt.length >= 2 && txt.length <= 36 && txt !== "×";
    });
    for (const btn of remainingBtns) {
      consumedButtons.add(btn);
      entries.push({
        id: `act-${entries.length}`,
        kind: "action",
        label: cleanElementText(btn),
        group: resolveGroupTitle(btn, root),
        button: btn,
      });
    }
  }

  return entries;
}

function getEntryAnchor(entry: DrawerEntry): HTMLElement {
  if (entry.kind === "control") return entry.primary;
  if (entry.kind === "segmented") return entry.buttons[0]!;
  return entry.button;
}

function mergeUniqueEntries(target: DrawerEntry[], incoming: DrawerEntry[]): void {
  const seen = new Set(target.map(e => e.id));
  for (const e of incoming) {
    if (!seen.has(e.id)) {
      seen.add(e.id);
      target.push(e);
    }
  }
}

function assignEntriesToCards(
  simCards: HTMLElement[],
  entries: DrawerEntry[],
  fallbackTitle: string,
): CardAssignment[] {
  if (simCards.length === 0 || entries.length === 0) return [];

  const directMap = new Map<HTMLElement, DrawerEntry[]>();
  for (const card of simCards) directMap.set(card, []);
  const sharedEntries: DrawerEntry[] = [];

  for (const entry of entries) {
    const anchor = getEntryAnchor(entry);
    // Find deepest simulation card that contains this control
    let ownerCard: HTMLElement | undefined;
    for (const card of simCards) {
      if (card.contains(anchor)) {
        if (!ownerCard || ownerCard.contains(card)) {
          ownerCard = card;
        }
      }
    }
    if (ownerCard) {
      directMap.get(ownerCard)!.push(entry);
    } else {
      sharedEntries.push(entry);
    }
  }

  if (sharedEntries.length > 0) {
    const cardsWithoutDirect = simCards.filter(c => (directMap.get(c)?.length ?? 0) === 0);
    const targets = cardsWithoutDirect.length > 0 ? cardsWithoutDirect : simCards;
    for (const target of targets) {
      mergeUniqueEntries(directMap.get(target)!, sharedEntries);
    }
  }

  const rawAssignments: CardAssignment[] = simCards
    .map(card => ({
      card,
      title: resolveCardTitle(card, fallbackTitle),
      entries: directMap.get(card) ?? [],
    }))
    .filter(item => item.entries.length > 0);

  // Guard: if two tags would land on the same vertical spot along the same right edge, merge into one tag
  const merged: CardAssignment[] = [];
  for (const item of rawAssignments) {
    const r = item.card.getBoundingClientRect();
    const midY = r.top + r.height / 2;
    const collision = merged.find(prev => {
      const pr = prev.card.getBoundingClientRect();
      const prevMidY = pr.top + pr.height / 2;
      return Math.abs(r.right - pr.right) < 48 && Math.abs(midY - prevMidY) < 48;
    });
    if (collision) {
      mergeUniqueEntries(collision.entries, item.entries);
    } else {
      merged.push(item);
    }
  }

  return merged;
}

export function createParamsDrawer(hostContainer: HTMLElement, mainEl: HTMLElement): ParamsDrawerController {
  const wrap = document.createElement("div");
  wrap.className = "params-dock";
  wrap.hidden = true;

  // Fallback global tag (only shown if a lab has editable controls without any detected simulation card)
  const triggerTag = document.createElement("button");
  triggerTag.type = "button";
  triggerTag.className = "params-reveal-tag";
  triggerTag.hidden = true;
  triggerTag.setAttribute("aria-label", "Open parameters sidebar");
  triggerTag.setAttribute("aria-expanded", "false");
  triggerTag.innerHTML =
    `<span class="params-reveal-grip" aria-hidden="true"></span>` +
    `<span class="params-tag-label">Parameters</span>` +
    `<span class="params-tag-count" aria-hidden="true">0</span>` +
    `<svg class="params-tag-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`;
  const countBadge = triggerTag.querySelector<HTMLSpanElement>(".params-tag-count")!;

  const sidebar = document.createElement("aside");
  sidebar.className = "params-sidebar";
  sidebar.setAttribute("aria-label", "Simulation parameters sidebar");
  sidebar.hidden = true;

  const sidebarHeader = document.createElement("div");
  sidebarHeader.className = "params-sidebar-header";
  const titleWrap = document.createElement("div");
  titleWrap.className = "params-sidebar-title-wrap";
  const titleEl = document.createElement("h2");
  titleEl.className = "params-sidebar-title";
  titleEl.textContent = "Parameters";
  const labSubEl = document.createElement("p");
  labSubEl.className = "params-sidebar-sub";
  titleWrap.append(titleEl, labSubEl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "params-sidebar-close";
  closeBtn.setAttribute("aria-label", "Close parameters sidebar");
  closeBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
  sidebarHeader.append(titleWrap, closeBtn);

  const searchWrap = document.createElement("div");
  searchWrap.className = "params-sidebar-search";
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.placeholder = "Filter variables…";
  searchInput.setAttribute("aria-label", "Filter parameters");
  searchWrap.append(searchInput);

  const bodyEl = document.createElement("div");
  bodyEl.className = "params-sidebar-body";

  sidebar.append(sidebarHeader, searchWrap, bodyEl);
  wrap.append(triggerTag, sidebar);
  hostContainer.append(wrap);

  let isInApp = false;
  let isOpen = false;
  let activeLabTitle = "";
  let activeCard: HTMLElement | null = null;
  let currentAssignments: CardAssignment[] = [];
  let fallbackEntries: DrawerEntry[] = [];
  let currentBindings: MirrorBinding[] = [];
  let lastSigKeys: string[] = [];
  let lastRenderedCard: HTMLElement | null = null;
  let scanRaf = 0;
  let closeTimer: number | undefined;
  let resizeTimer: number | undefined;
  let isDraggingInSidebar = false;
  let pendingRebuildOnIdle = false;
  let isPushingToSource = false;
  const visualCardSet = new Set<HTMLElement>();
  const cardTagMap = new Map<HTMLElement, HTMLDivElement>();
  const syntheticShells = new Map<HTMLElement, HTMLElement>();

  function clearCloseTimer(): void {
    if (closeTimer !== undefined) {
      window.clearTimeout(closeTimer);
      closeTimer = undefined;
    }
  }

  function dispatchViewportResize(): void {
    window.dispatchEvent(new Event("resize"));
    if (resizeTimer !== undefined) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resizeTimer = undefined;
      window.dispatchEvent(new Event("resize"));
    }, 230);
  }

  function ensureCardVisibleCentered(card: HTMLElement | null, centerAlways: boolean): void {
    if (!card || !card.isConnected) return;
    window.setTimeout(() => {
      if (!card.isConnected || !isOpen) return;
      const r = card.getBoundingClientRect();
      const clipped = r.top < 64 || r.bottom > window.innerHeight - 24;
      if (centerAlways || clipped) {
        card.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }
    }, 180);
  }

  function isPointerOverSidebarOrTag(): boolean {
    if (sidebar.matches(":hover") || triggerTag.matches(":hover")) return true;
    for (const tag of cardTagMap.values()) {
      if (tag.matches(":hover")) return true;
    }
    return false;
  }

  function scheduleHoverClose(delayMs = 260): void {
    clearCloseTimer();
    if (isDraggingInSidebar) return;
    closeTimer = window.setTimeout(() => {
      closeTimer = undefined;
      if (!isDraggingInSidebar && !isPointerOverSidebarOrTag()) {
        setOpen(false);
      }
    }, delayMs);
  }

  function updateCardTagActiveStates(): void {
    for (const [card, tag] of cardTagMap.entries()) {
      const active = isOpen && activeCard === card;
      tag.classList.toggle("is-active", active);
      tag.setAttribute("aria-expanded", String(active));
    }
  }

  function setOpen(next: boolean, targetCard?: HTMLElement | null, centerOnOpen = false): void {
    clearCloseTimer();
    const resolved = next && isInApp;
    const prevOpen = isOpen;
    const prevCard = activeCard;
    isOpen = resolved;
    if (targetCard !== undefined) {
      activeCard = targetCard;
    }
    if (!isOpen) {
      activeCard = null;
    }
    wrap.classList.toggle("is-open", isOpen);
    document.body.classList.toggle("params-sidebar-open", isOpen);
    sidebar.hidden = !isOpen;
    triggerTag.setAttribute("aria-expanded", String(isOpen && activeCard === null));
    updateCardTagActiveStates();
    if (isOpen) {
      rebuildOrSync(prevCard !== activeCard || !prevOpen);
      ensureCardVisibleCentered(activeCard, centerOnOpen);
    }
    if (resolved !== prevOpen) {
      dispatchViewportResize();
    }
  }

  function cleanupCardTag(card: HTMLElement, tag: HTMLDivElement): void {
    tag.remove();
    card.classList.remove(SIM_CARD_CLASS);
    const parent = card.parentElement;
    if (parent?.classList.contains(SHELL_CLASS)) {
      parent.classList.remove(SHELL_HAS_TAG_CLASS);
    }
    const syntheticShell = syntheticShells.get(card);
    if (syntheticShell) {
      syntheticShells.delete(card);
      if (syntheticShell.parentElement && card.parentElement === syntheticShell) {
        syntheticShell.parentElement.insertBefore(card, syntheticShell);
      }
      syntheticShell.remove();
    }
  }

  function removeAllCardTags(): void {
    for (const card of visualCardSet) {
      card.classList.remove(VISUAL_CARD_CLASS);
    }
    visualCardSet.clear();
    for (const [card, tag] of cardTagMap.entries()) {
      cleanupCardTag(card, tag);
    }
    cardTagMap.clear();
  }

  function syncVisualCardClasses(simCards: HTMLElement[]): void {
    const activeVisualSet = new Set(simCards);
    for (const oldCard of Array.from(visualCardSet)) {
      if (!oldCard.isConnected || !activeVisualSet.has(oldCard)) {
        oldCard.classList.remove(VISUAL_CARD_CLASS);
        visualCardSet.delete(oldCard);
      }
    }
    for (const card of simCards) {
      if (!visualCardSet.has(card)) {
        card.classList.add(VISUAL_CARD_CLASS);
        visualCardSet.add(card);
      }
    }
  }

  function syncCardTags(assignments: CardAssignment[]): void {
    const activeSet = new Set(assignments.map(a => a.card));

    // Remove tags for cards that no longer exist or no longer have params
    for (const [card, tag] of Array.from(cardTagMap.entries())) {
      if (!card.isConnected || !activeSet.has(card)) {
        cleanupCardTag(card, tag);
        cardTagMap.delete(card);
      }
    }

    for (const item of assignments) {
      const varCount = item.entries.filter(e => e.kind !== "action").length || item.entries.length;
      let tag = cardTagMap.get(item.card);
      item.card.classList.add(SIM_CARD_CLASS);

      if (!tag) {
        tag = document.createElement("div");
        tag.setAttribute("role", "button");
        tag.tabIndex = 0;
        tag.className = CARD_TAG_CLASS;
        tag.setAttribute("aria-expanded", "false");
        tag.innerHTML =
          `<div class="${CARD_TAG_INNER_CLASS}">` +
          `<span class="params-reveal-grip" aria-hidden="true"></span>` +
          `<span class="params-tag-label">Parameters</span>` +
          `<span class="params-tag-count" aria-hidden="true">0</span>` +
          `<svg class="params-tag-chevron" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>` +
          `</div>`;

        const boundCard = item.card;
        tag.addEventListener("mouseenter", () => {
          clearCloseTimer();
          setOpen(true, boundCard, false);
        });
        tag.addEventListener("click", e => {
          e.stopPropagation();
          clearCloseTimer();
          if (isOpen && activeCard === boundCard) {
            setOpen(false);
          } else {
            setOpen(true, boundCard, true);
          }
        });
        tag.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            clearCloseTimer();
            if (isOpen && activeCard === boundCard) {
              setOpen(false);
            } else {
              setOpen(true, boundCard, true);
            }
          }
        });
        tag.addEventListener("mouseleave", () => {
          if (isOpen) scheduleHoverClose(820);
        });

        cardTagMap.set(item.card, tag);
      }

      const parentEl = item.card.parentElement;
      if (parentEl?.classList.contains(SHELL_CLASS)) {
        parentEl.classList.add(SHELL_HAS_TAG_CLASS);
        if (tag.parentElement !== parentEl || tag.previousElementSibling !== item.card) {
          parentEl.append(tag);
        }
      } else if (parentEl && !hasReactOwner(item.card)) {
        const shell = document.createElement("div");
        shell.className = `${SHELL_CLASS} ${SHELL_HAS_TAG_CLASS}`;
        parentEl.insertBefore(shell, item.card);
        shell.append(item.card, tag);
        syntheticShells.set(item.card, shell);
      } else if (tag.parentElement !== item.card) {
        item.card.append(tag);
      }

      tag.setAttribute("aria-label", `Open parameters for ${item.title}`);
      const badge = tag.querySelector<HTMLSpanElement>(".params-tag-count");
      if (badge && badge.textContent !== String(varCount)) {
        badge.textContent = String(varCount);
      }
    }

    updateCardTagActiveStates();
  }

  function applyFilter(): void {
    const q = searchInput.value.trim().toLowerCase();
    const visibleGroups = new Set<string>();
    for (const b of currentBindings) {
      const show = !q || b.searchKey.includes(q);
      b.row.hidden = !show;
      if (show) visibleGroups.add(b.entry.group);
    }
    for (const grpHead of bodyEl.querySelectorAll<HTMLElement>(".params-group-heading")) {
      const grpName = grpHead.dataset.group ?? "";
      grpHead.hidden = !visibleGroups.has(grpName);
    }
  }

  function attachNumericStepper(
    parentWrap: HTMLElement,
    mirrorNum: HTMLInputElement,
    labelText: string,
    getRangeEl: () => HTMLInputElement | null,
    getNumEl: () => HTMLInputElement | null,
    commitValue: (nextVal: string) => void,
  ): { decBtn: HTMLButtonElement; incBtn: HTMLButtonElement } {
    const stepperWrap = document.createElement("div");
    stepperWrap.className = "params-stepper";

    const decBtn = document.createElement("button");
    decBtn.type = "button";
    decBtn.className = "params-step-btn";
    decBtn.setAttribute("aria-label", `Decrease ${labelText}`);
    decBtn.textContent = "−";

    const incBtn = document.createElement("button");
    incBtn.type = "button";
    incBtn.className = "params-step-btn";
    incBtn.setAttribute("aria-label", `Increase ${labelText}`);
    incBtn.textContent = "+";

    const stepBy = (dir: -1 | 1) => {
      const rangeEl = getRangeEl();
      const numEl = getNumEl();
      const stepNum = resolveNumericStepValue(rangeEl, numEl);
      const minVal = parseFiniteNum(mirrorNum.min) ?? parseFiniteNum(rangeEl?.min);
      const maxVal = parseFiniteNum(mirrorNum.max) ?? parseFiniteNum(rangeEl?.max);
      const cur = parseFiniteNum(mirrorNum.value) ?? minVal ?? 0;
      const decimals = Math.max(decimalsOf(stepNum), decimalsOf(minVal ?? 0), decimalsOf(cur));
      let next = cur + dir * stepNum;
      if (minVal !== null) next = Math.max(minVal, next);
      if (maxVal !== null) next = Math.min(maxVal, next);
      const snapped = Number(next.toFixed(Math.min(6, decimals)));
      const nextStr = String(snapped);
      mirrorNum.value = nextStr;
      commitValue(nextStr);
    };

    const bindHold = (btn: HTMLButtonElement, dir: -1 | 1) => {
      let holdDelay: number | undefined;
      let holdInterval: number | undefined;
      let didHandlePointer = false;

      const stopHold = () => {
        if (holdDelay !== undefined) {
          window.clearTimeout(holdDelay);
          holdDelay = undefined;
        }
        if (holdInterval !== undefined) {
          window.clearInterval(holdInterval);
          holdInterval = undefined;
        }
      };

      btn.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        e.preventDefault();
        didHandlePointer = true;
        stepBy(dir);
        stopHold();
        holdDelay = window.setTimeout(() => {
          holdInterval = window.setInterval(() => stepBy(dir), 55);
        }, 340);
        window.addEventListener("pointerup", stopHold, { once: true, passive: true });
        window.addEventListener("pointercancel", stopHold, { once: true, passive: true });
      });

      btn.addEventListener("pointerup", stopHold);
      btn.addEventListener("pointerleave", stopHold);
      btn.addEventListener("pointercancel", stopHold);
      btn.addEventListener("click", e => {
        e.stopPropagation();
        if (didHandlePointer) {
          didHandlePointer = false;
          return;
        }
        stepBy(dir);
      });
    };

    bindHold(decBtn, -1);
    bindHold(incBtn, 1);

    mirrorNum.addEventListener("keydown", e => {
      if (e.key === "ArrowUp") {
        e.preventDefault();
        stepBy(1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        stepBy(-1);
      }
    });

    stepperWrap.append(decBtn, mirrorNum, incBtn);
    parentWrap.append(stepperWrap);
    return { decBtn, incBtn };
  }

  function buildControlCard(entry: DrawerEntry): MirrorBinding {
    if (entry.kind === "segmented") {
      const card = document.createElement("div");
      card.className = "params-var-card";
      const topRow = document.createElement("div");
      topRow.className = "params-var-top";
      const nameEl = document.createElement("span");
      nameEl.className = "params-var-name";
      nameEl.textContent = entry.label;
      topRow.append(nameEl);
      card.append(topRow);

      const segGrid = document.createElement("div");
      segGrid.className = "params-seg-grid";
      const mirrorBtns = entry.buttons.map(srcBtn => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "params-seg-btn";
        b.textContent = cleanElementText(srcBtn);
        b.addEventListener("click", () => {
          srcBtn.click();
          requestAnimationFrame(() => rebuildOrSync(false));
        });
        segGrid.append(b);
        return { srcBtn, b };
      });
      card.append(segGrid);

      const syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "segmented") {
          nameEl.textContent = nextEntry.label;
        }
        for (const { srcBtn, b } of mirrorBtns) {
          const nextLabel = cleanElementText(srcBtn);
          if (b.textContent !== nextLabel) b.textContent = nextLabel;
          const active = isButtonSelected(srcBtn);
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
      };
      syncFn();

      return {
        entry,
        row: card,
        searchKey: `${entry.label} ${entry.group} ${entry.buttons.map(cleanElementText).join(" ")}`.toLowerCase(),
        syncFromSource: syncFn,
      };
    }

    if (entry.kind === "action") {
      const card = document.createElement("div");
      card.className = "params-action-row";
      const actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = "params-action-btn";
      actBtn.textContent = entry.label;
      actBtn.addEventListener("click", () => {
        entry.button.click();
        requestAnimationFrame(() => rebuildOrSync(false));
      });
      card.append(actBtn);

      return {
        entry,
        row: card,
        searchKey: `${entry.label} ${entry.group}`.toLowerCase(),
        syncFromSource: (nextEntry?: DrawerEntry) => {
          if (nextEntry && nextEntry.kind === "action") {
            actBtn.textContent = nextEntry.label;
          }
          actBtn.disabled = entry.button.disabled;
        },
      };
    }

    const src = entry.primary;
    const card = document.createElement("div");
    card.className = "params-var-card";

    const topRow = document.createElement("div");
    topRow.className = "params-var-top";
    const nameEl = document.createElement("span");
    nameEl.className = "params-var-name";
    nameEl.textContent = entry.label;

    const valBadge = document.createElement("span");
    valBadge.className = "params-var-val";
    topRow.append(nameEl, valBadge);
    card.append(topRow);

    let syncFn: (nextEntry?: DrawerEntry) => void = () => {};

    if (entry.companionRange && entry.companionNumber) {
      const rangeSrc = entry.companionRange;
      const numSrc = entry.companionNumber;
      const ctrlWrap = document.createElement("div");
      ctrlWrap.className = "params-var-dual";

      const mirrorRange = document.createElement("input");
      mirrorRange.type = "range";
      mirrorRange.className = "params-range";
      mirrorRange.min = rangeSrc.min || "0";
      mirrorRange.max = rangeSrc.max || "10";
      mirrorRange.step = resolveRangeStepAttr(rangeSrc);
      mirrorRange.value = rangeSrc.value;
      updateRangeFill(mirrorRange);

      const mirrorNum = document.createElement("input");
      mirrorNum.type = "number";
      mirrorNum.className = "params-number";
      if (numSrc.min || rangeSrc.min) mirrorNum.min = numSrc.min || rangeSrc.min;
      if (numSrc.max || rangeSrc.max) mirrorNum.max = numSrc.max || rangeSrc.max;
      mirrorNum.step = numSrc.step || resolveRangeStepAttr(rangeSrc);
      mirrorNum.value = numSrc.value;

      let activeNumInteract = false;
      const pushDualValue = (val: string, updateRange = true) => {
        valBadge.textContent = entry.unit ? `${val} ${entry.unit}` : val;
        if (updateRange) {
          mirrorRange.value = val;
          updateRangeFill(mirrorRange);
        }
        if (mirrorNum.value !== val && document.activeElement !== mirrorNum) {
          mirrorNum.value = val;
        }
        isPushingToSource = true;
        try {
          setNativeValue(rangeSrc, val);
          setNativeValue(numSrc, val);
        } finally {
          isPushingToSource = false;
        }
      };

      mirrorRange.addEventListener("input", () => {
        mirrorNum.value = mirrorRange.value;
        updateRangeFill(mirrorRange);
        pushDualValue(mirrorRange.value, false);
      });
      mirrorRange.addEventListener("change", () => {
        mirrorNum.value = mirrorRange.value;
        updateRangeFill(mirrorRange);
        pushDualValue(mirrorRange.value, false);
      });

      mirrorNum.addEventListener("focus", () => { activeNumInteract = true; });
      mirrorNum.addEventListener("blur", () => {
        activeNumInteract = false;
        const parsed = parseFiniteNum(mirrorNum.value);
        const minV = parseFiniteNum(mirrorNum.min);
        const maxV = parseFiniteNum(mirrorNum.max);
        if (parsed === null) {
          mirrorNum.value = numSrc.value;
          return;
        }
        let clamped = parsed;
        if (minV !== null) clamped = Math.max(minV, clamped);
        if (maxV !== null) clamped = Math.min(maxV, clamped);
        const str = String(clamped);
        mirrorNum.value = str;
        pushDualValue(str, true);
      });
      mirrorNum.addEventListener("input", () => {
        if (mirrorNum.value.trim() === "") return;
        const parsed = parseFiniteNum(mirrorNum.value);
        if (parsed === null) return;
        pushDualValue(mirrorNum.value, true);
      });

      const boundsWrap = document.createElement("div");
      boundsWrap.className = "params-dual-bottom";
      const boundsHint = document.createElement("span");
      boundsHint.className = "params-bounds-hint";
      boundsHint.textContent = `${mirrorRange.min} – ${mirrorRange.max}`;
      boundsWrap.append(boundsHint);

      attachNumericStepper(
        boundsWrap,
        mirrorNum,
        entry.label,
        () => rangeSrc,
        () => numSrc,
        nextVal => pushDualValue(nextVal, true),
      );

      ctrlWrap.append(mirrorRange, boundsWrap);

      syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "control") {
          nameEl.textContent = nextEntry.label;
        }
        const nextMin = rangeSrc.min || "0";
        const nextMax = rangeSrc.max || "10";
        const nextStep = resolveRangeStepAttr(rangeSrc);
        if (mirrorRange.min !== nextMin) mirrorRange.min = nextMin;
        if (mirrorRange.max !== nextMax) mirrorRange.max = nextMax;
        if (mirrorRange.step !== nextStep) mirrorRange.step = nextStep;
        boundsHint.textContent = `${nextMin} – ${nextMax}`;
        if (!isDraggingInSidebar && document.activeElement !== mirrorRange) {
          mirrorRange.value = rangeSrc.value;
          updateRangeFill(mirrorRange);
        }
        if (!activeNumInteract && document.activeElement !== mirrorNum) {
          mirrorNum.value = numSrc.value;
        }
        valBadge.textContent = entry.unit ? `${numSrc.value} ${entry.unit}` : numSrc.value;
      };
      syncFn();
      card.append(ctrlWrap);
    } else if (src instanceof HTMLSelectElement) {
      const mirrorSelect = document.createElement("select");
      mirrorSelect.className = "params-select";
      for (const opt of Array.from(src.options)) {
        const o = document.createElement("option");
        o.value = opt.value;
        o.textContent = opt.textContent;
        mirrorSelect.append(o);
      }
      mirrorSelect.value = src.value;
      mirrorSelect.addEventListener("change", () => {
        valBadge.textContent = mirrorSelect.selectedOptions[0]?.textContent ?? mirrorSelect.value;
        setNativeValue(src, mirrorSelect.value);
      });
      syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "control") {
          nameEl.textContent = nextEntry.label;
        }
        if (document.activeElement !== mirrorSelect) mirrorSelect.value = src.value;
        valBadge.textContent = src.selectedOptions[0]?.textContent ?? src.value;
      };
      syncFn();
      card.append(mirrorSelect);
    } else if (src.type === "checkbox" || src.type === "radio") {
      const toggleWrap = document.createElement("label");
      toggleWrap.className = "params-toggle-row";
      const mirrorCheck = document.createElement("input");
      mirrorCheck.type = src.type;
      mirrorCheck.className = "params-checkbox";
      mirrorCheck.checked = src.checked;
      const stateText = document.createElement("span");
      stateText.className = "params-toggle-state";
      mirrorCheck.addEventListener("change", () => {
        const checked = mirrorCheck.checked;
        stateText.textContent = checked ? "Enabled" : "Off";
        valBadge.textContent = checked ? "ON" : "OFF";
        setNativeValue(src, checked);
      });
      syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "control") {
          nameEl.textContent = nextEntry.label;
        }
        if (document.activeElement !== mirrorCheck) mirrorCheck.checked = src.checked;
        stateText.textContent = src.checked ? "Enabled" : "Off";
        valBadge.textContent = src.checked ? "ON" : "OFF";
      };
      syncFn();
      toggleWrap.append(mirrorCheck, stateText);
      card.append(toggleWrap);
    } else if (src.type === "range") {
      const ctrlWrap = document.createElement("div");
      ctrlWrap.className = "params-var-dual";

      const mirrorRange = document.createElement("input");
      mirrorRange.type = "range";
      mirrorRange.className = "params-range";
      mirrorRange.min = src.min || "0";
      mirrorRange.max = src.max || "100";
      mirrorRange.step = resolveRangeStepAttr(src);
      mirrorRange.value = src.value;
      updateRangeFill(mirrorRange);

      const mirrorNum = document.createElement("input");
      mirrorNum.type = "number";
      mirrorNum.className = "params-number";
      if (src.min) mirrorNum.min = src.min;
      if (src.max) mirrorNum.max = src.max;
      mirrorNum.step = resolveRangeStepAttr(src);
      mirrorNum.value = src.value;

      let activeNumInteract = false;
      const pushRangeValue = (val: string, updateRange = true) => {
        valBadge.textContent = entry.unit ? `${val} ${entry.unit}` : val;
        if (updateRange) {
          mirrorRange.value = val;
          updateRangeFill(mirrorRange);
        }
        if (mirrorNum.value !== val && document.activeElement !== mirrorNum) {
          mirrorNum.value = val;
        }
        isPushingToSource = true;
        try {
          setNativeValue(src, val);
        } finally {
          isPushingToSource = false;
        }
      };

      mirrorRange.addEventListener("input", () => {
        mirrorNum.value = mirrorRange.value;
        updateRangeFill(mirrorRange);
        pushRangeValue(mirrorRange.value, false);
      });
      mirrorRange.addEventListener("change", () => {
        mirrorNum.value = mirrorRange.value;
        updateRangeFill(mirrorRange);
        pushRangeValue(mirrorRange.value, false);
      });

      mirrorNum.addEventListener("focus", () => { activeNumInteract = true; });
      mirrorNum.addEventListener("blur", () => {
        activeNumInteract = false;
        const parsed = parseFiniteNum(mirrorNum.value);
        const minV = parseFiniteNum(mirrorNum.min);
        const maxV = parseFiniteNum(mirrorNum.max);
        if (parsed === null) {
          mirrorNum.value = src.value;
          return;
        }
        let clamped = parsed;
        if (minV !== null) clamped = Math.max(minV, clamped);
        if (maxV !== null) clamped = Math.min(maxV, clamped);
        const str = String(clamped);
        mirrorNum.value = str;
        pushRangeValue(str, true);
      });
      mirrorNum.addEventListener("input", () => {
        if (mirrorNum.value.trim() === "") return;
        const parsed = parseFiniteNum(mirrorNum.value);
        if (parsed === null) return;
        pushRangeValue(mirrorNum.value, true);
      });

      const boundsWrap = document.createElement("div");
      boundsWrap.className = "params-dual-bottom";
      const boundsHint = document.createElement("span");
      boundsHint.className = "params-bounds-hint";
      boundsHint.textContent = `${mirrorRange.min} – ${mirrorRange.max}`;
      boundsWrap.append(boundsHint);

      attachNumericStepper(
        boundsWrap,
        mirrorNum,
        entry.label,
        () => src,
        () => null,
        nextVal => pushRangeValue(nextVal, true),
      );

      ctrlWrap.append(mirrorRange, boundsWrap);

      syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "control") {
          nameEl.textContent = nextEntry.label;
        }
        const nextMin = src.min || "0";
        const nextMax = src.max || "100";
        const nextStep = resolveRangeStepAttr(src);
        if (mirrorRange.min !== nextMin) mirrorRange.min = nextMin;
        if (mirrorRange.max !== nextMax) mirrorRange.max = nextMax;
        if (mirrorRange.step !== nextStep) mirrorRange.step = nextStep;
        boundsHint.textContent = `${nextMin} – ${nextMax}`;
        if (!isDraggingInSidebar && document.activeElement !== mirrorRange) {
          mirrorRange.value = src.value;
          updateRangeFill(mirrorRange);
        }
        if (!activeNumInteract && document.activeElement !== mirrorNum) {
          mirrorNum.value = src.value;
        }
        valBadge.textContent = entry.unit ? `${src.value} ${entry.unit}` : src.value;
      };
      syncFn();
      card.append(ctrlWrap);
    } else if (src.type === "number") {
      const mirrorNum = document.createElement("input");
      mirrorNum.type = "number";
      mirrorNum.className = "params-number";
      if (src.min) mirrorNum.min = src.min;
      if (src.max) mirrorNum.max = src.max;
      if (src.step) mirrorNum.step = src.step;
      mirrorNum.value = src.value;

      const pushNum = (val: string) => {
        valBadge.textContent = entry.unit ? `${val} ${entry.unit}` : val;
        isPushingToSource = true;
        try {
          setNativeValue(src, val);
        } finally {
          isPushingToSource = false;
        }
      };

      mirrorNum.addEventListener("input", () => {
        if (mirrorNum.value.trim() === "") return;
        const parsed = parseFiniteNum(mirrorNum.value);
        if (parsed === null) return;
        pushNum(mirrorNum.value);
      });
      mirrorNum.addEventListener("blur", () => {
        if (mirrorNum.value.trim() === "" || parseFiniteNum(mirrorNum.value) === null) {
          mirrorNum.value = src.value;
        }
      });

      const rowWrap = document.createElement("div");
      rowWrap.className = "params-dual-bottom params-dual-bottom-end";
      attachNumericStepper(
        rowWrap,
        mirrorNum,
        entry.label,
        () => null,
        () => src,
        nextVal => pushNum(nextVal),
      );

      syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "control") {
          nameEl.textContent = nextEntry.label;
        }
        if (document.activeElement !== mirrorNum) mirrorNum.value = src.value;
        valBadge.textContent = entry.unit ? `${src.value} ${entry.unit}` : src.value;
      };
      syncFn();
      card.append(rowWrap);
    } else {
      const mirrorInput = document.createElement("input");
      mirrorInput.type = "text";
      mirrorInput.className = "params-text-input";
      mirrorInput.value = src.value;
      mirrorInput.addEventListener("input", () => {
        valBadge.textContent = entry.unit ? `${mirrorInput.value} ${entry.unit}` : mirrorInput.value;
        isPushingToSource = true;
        try {
          setNativeValue(src, mirrorInput.value);
        } finally {
          isPushingToSource = false;
        }
      });
      syncFn = (nextEntry?: DrawerEntry) => {
        if (nextEntry && nextEntry.kind === "control") {
          nameEl.textContent = nextEntry.label;
        }
        if (document.activeElement !== mirrorInput) mirrorInput.value = src.value;
        valBadge.textContent = entry.unit ? `${src.value} ${entry.unit}` : src.value;
      };
      syncFn();
      card.append(mirrorInput);
    }

    return {
      entry,
      row: card,
      searchKey: `${entry.label} ${entry.group} ${entry.unit}`.toLowerCase(),
      syncFromSource: syncFn,
    };
  }

  function entrySignature(e: DrawerEntry): string {
    if (e.kind === "control") {
      return `c:${getStableElementId(e.primary)}:${e.companionRange ? getStableElementId(e.companionRange) : ""}:${e.companionNumber ? getStableElementId(e.companionNumber) : ""}:${e.primary.tagName}:${e.primary.getAttribute("type") ?? ""}`;
    }
    if (e.kind === "segmented") {
      return `s:${e.buttons.map(getStableElementId).join(",")}`;
    }
    return `a:${getStableElementId(e.button)}`;
  }

  function rebuildOrSync(forceRebuild = false): void {
    if (!isInApp) return;
    const hiddenContainers = syncHiddenParamContainers(mainEl);
    const allEntries = collectControls(mainEl, hiddenContainers);
    const simCards = findSimulationCards(mainEl);
    currentAssignments = assignEntriesToCards(simCards, allEntries, activeLabTitle);
    fallbackEntries = allEntries;

    syncVisualCardClasses(simCards);
    syncCardTags(currentAssignments);

    // Fallback global tag is only shown when a view has editable controls but zero simulation cards
    const useFallbackGlobal = currentAssignments.length === 0 && allEntries.length > 0;
    const totalVarCount = allEntries.filter(e => e.kind !== "action").length || allEntries.length;
    countBadge.textContent = String(totalVarCount);
    triggerTag.hidden = !useFallbackGlobal;

    if (!isOpen) {
      lastSigKeys = [];
      lastRenderedCard = null;
      return;
    }

    let entriesToShow: DrawerEntry[] = [];
    let subTitle = activeLabTitle;
    let resolvedCard: HTMLElement | null = activeCard;

    if (currentAssignments.length > 0) {
      const matched = activeCard
        ? currentAssignments.find(a => a.card === activeCard)
        : currentAssignments[0];
      const chosen = matched ?? currentAssignments[0]!;
      activeCard = chosen.card;
      resolvedCard = chosen.card;
      entriesToShow = chosen.entries;
      subTitle = chosen.title;
      updateCardTagActiveStates();
    } else {
      activeCard = null;
      resolvedCard = null;
      entriesToShow = fallbackEntries;
    }

    labSubEl.textContent = subTitle;

    const nextSig = entriesToShow.map(entrySignature);
    const sameOrder =
      !forceRebuild &&
      resolvedCard === lastRenderedCard &&
      nextSig.length === lastSigKeys.length &&
      nextSig.every((k, idx) => k === lastSigKeys[idx]);

    if (sameOrder && currentBindings.length > 0) {
      for (let idx = 0; idx < currentBindings.length; idx++) {
        const b = currentBindings[idx]!;
        const nextEntry = entriesToShow[idx];
        if (nextEntry) b.entry = nextEntry;
        b.syncFromSource(nextEntry);
      }
      return;
    }

    // Never tear down active slider/input DOM nodes mid-drag or while focused in the sidebar
    if (!forceRebuild && (isDraggingInSidebar || bodyEl.contains(document.activeElement))) {
      pendingRebuildOnIdle = true;
      for (const b of currentBindings) b.syncFromSource();
      return;
    }

    pendingRebuildOnIdle = false;
    const prevScroll = resolvedCard === lastRenderedCard ? bodyEl.scrollTop : 0;
    lastSigKeys = nextSig;
    lastRenderedCard = resolvedCard;
    bodyEl.replaceChildren();
    currentBindings = [];

    if (entriesToShow.length === 0) {
      const empty = document.createElement("p");
      empty.className = "params-sidebar-empty";
      empty.textContent = "No editable variables found for this card.";
      bodyEl.append(empty);
      return;
    }

    let lastGroup = "";
    for (const entry of entriesToShow) {
      if (entry.group !== lastGroup) {
        lastGroup = entry.group;
        const grpHeading = document.createElement("div");
        grpHeading.className = "params-group-heading";
        grpHeading.dataset.group = entry.group;
        grpHeading.textContent = entry.group;
        bodyEl.append(grpHeading);
      }
      const binding = buildControlCard(entry);
      currentBindings.push(binding);
      bodyEl.append(binding.row);
    }

    applyFilter();
    bodyEl.scrollTop = prevScroll;
  }

  function scheduleRefresh(): void {
    if (!isInApp || scanRaf) return;
    scanRaf = requestAnimationFrame(() => {
      scanRaf = 0;
      rebuildOrSync(false);
    });
  }

  const isOurCardTagNode = (node: Node) =>
    node instanceof HTMLElement &&
    (node.classList.contains(CARD_TAG_CLASS) || node.classList.contains(SHELL_CLASS));

  const mo = new MutationObserver(mutations => {
    const hasRelevant = mutations.some(m => {
      if (
        m.target instanceof HTMLElement &&
        (m.target.closest(`.${CARD_TAG_CLASS}`) ||
          (m.target.classList.contains(SHELL_CLASS) && m.type === "attributes"))
      ) {
        return false;
      }
      if (m.type === "attributes" && m.attributeName === "class") {
        return false;
      }
      if (m.type === "childList") {
        const addedAllOurs =
          m.addedNodes.length > 0 && Array.from(m.addedNodes).every(isOurCardTagNode);
        const removedAllOurs =
          m.removedNodes.length > 0 && Array.from(m.removedNodes).every(isOurCardTagNode);
        if (
          (addedAllOurs && m.removedNodes.length === 0) ||
          (removedAllOurs && m.addedNodes.length === 0) ||
          (addedAllOurs && removedAllOurs)
        ) {
          return false;
        }
      }
      return true;
    });
    if (hasRelevant) scheduleRefresh();
  });
  mo.observe(mainEl, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "disabled", "value", "aria-selected", "aria-pressed"],
  });

  const onMainInput = () => {
    if (!isInApp || !isOpen || isPushingToSource) return;
    for (const b of currentBindings) b.syncFromSource();
  };
  mainEl.addEventListener("input", onMainInput);
  mainEl.addEventListener("change", onMainInput);

  // Fallback global tag hover/click behavior
  triggerTag.addEventListener("mouseenter", () => {
    clearCloseTimer();
    setOpen(true, null);
  });
  triggerTag.addEventListener("click", () => {
    clearCloseTimer();
    setOpen(!isOpen, null);
  });
  triggerTag.addEventListener("mouseleave", () => {
    if (isOpen) scheduleHoverClose(260);
  });

  sidebar.addEventListener("mouseenter", () => {
    clearCloseTimer();
  });
  sidebar.addEventListener("mouseleave", () => {
    if (isOpen && !bodyEl.contains(document.activeElement)) {
      scheduleHoverClose(320);
    }
  });

  // Protect slider drags inside the sidebar from accidentally triggering mouseleave close or DOM rebuild
  sidebar.addEventListener("pointerdown", () => {
    isDraggingInSidebar = true;
    clearCloseTimer();
  });
  const onWindowPointerUp = () => {
    if (!isDraggingInSidebar) return;
    isDraggingInSidebar = false;
    if (pendingRebuildOnIdle) {
      pendingRebuildOnIdle = false;
      requestAnimationFrame(() => rebuildOrSync(false));
    }
    if (isOpen && !isPointerOverSidebarOrTag() && !bodyEl.contains(document.activeElement)) {
      scheduleHoverClose(420);
    }
  };
  window.addEventListener("pointerup", onWindowPointerUp);
  window.addEventListener("pointercancel", onWindowPointerUp);

  closeBtn.addEventListener("click", () => setOpen(false));
  searchInput.addEventListener("input", applyFilter);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && isOpen) setOpen(false);
  };
  document.addEventListener("keydown", onKeyDown);

  return {
    setInApp: (inApp: boolean, labTitle = "") => {
      isInApp = inApp;
      activeLabTitle = labTitle;
      labSubEl.textContent = activeLabTitle;
      wrap.hidden = !inApp;
      if (!inApp) {
        setOpen(false);
        removeAllCardTags();
        document.body.classList.remove("params-sidebar-open");
        currentBindings = [];
        currentAssignments = [];
        fallbackEntries = [];
        lastSigKeys = [];
        lastRenderedCard = null;
      } else {
        searchInput.value = "";
        setTimeout(() => rebuildOrSync(true), 60);
      }
    },
    refresh: () => scheduleRefresh(),
    close: () => setOpen(false),
    dispose: () => {
      clearCloseTimer();
      if (resizeTimer !== undefined) window.clearTimeout(resizeTimer);
      if (scanRaf) cancelAnimationFrame(scanRaf);
      mo.disconnect();
      removeAllCardTags();
      document.body.classList.remove("params-sidebar-open");
      mainEl.removeEventListener("input", onMainInput);
      mainEl.removeEventListener("change", onMainInput);
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerUp);
      document.removeEventListener("keydown", onKeyDown);
      wrap.remove();
    },
  };
}
