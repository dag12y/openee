import {
  formatPhasorPreview,
  parsePhasorStatement,
  type Complex,
  type ParsedPhasorStatement,
} from "../../../packages/engine-communications/src/ch1/s3/index.js";
import { renderLatex } from "./latex-ui";
import { element } from "./ui";
import { attachClickZoomGuard } from "./zoom-guard";

const TAU = 2 * Math.PI;

const ROW_PALETTE = [
  "#087a75",
  "#d97706",
  "#2563eb",
  "#9333ea",
  "#db2777",
  "#059669",
  "#dc2626",
  "#0284c7",
] as const;

type PhasorRow = {
  id: number;
  raw: string;
  color: string;
  visible: boolean;
  sliderMin: number;
  sliderMax: number;
  sliderStep: number;
  parsed: ParsedPhasorStatement | undefined;
  error: string | undefined;
};

type OutputMode = "re-im" | "re" | "im" | "mag";

function niceStep(span: number, targetTicks: number): number {
  const raw = span / Math.max(2, targetTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const mult = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  return mult * mag;
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) < 1e-9) return "0";
  return Number(v.toPrecision(4)).toString();
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  size = 8,
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const headLen = Math.min(size, len * 0.42);
  const ang = Math.atan2(dy, dx);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - headLen * Math.cos(ang - Math.PI / 6), y1 - headLen * Math.sin(ang - Math.PI / 6));
  ctx.lineTo(x1 - headLen * Math.cos(ang + Math.PI / 6), y1 - headLen * Math.sin(ang + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

export function createPhasorAdderView() {
  const root = element("section", undefined, "panel s3-phasor-adder");
  root.hidden = true;

  let nextRowId = 1;
  let active = false;
  let disposed = false;
  let fullscreen = false;
  let playing = true;
  let speed = 1;
  let showTrace = true;
  let showCircles = true;
  let showResultant = true;
  let outputMode: OutputMode = "re-im";
  let t = 0;
  let lastTime: number | undefined;
  let frame = 0;

  let panX = 0;
  let panY = 0;
  let zoom = 1;
  let panning = false;
  let panStartX = 0;
  let panStartY = 0;
  let origPanX = 0;
  let origPanY = 0;

  let planeW = 600;
  let planeH = 380;
  let outW = 600;
  let outH = 190;

  let lastFocusedInput: HTMLInputElement | undefined;

  const rows: PhasorRow[] = [];

  function parseRow(row: PhasorRow) {
    try {
      row.parsed = parsePhasorStatement(row.raw);
      row.error = undefined;
    } catch (err) {
      row.parsed = undefined;
      row.error = err instanceof Error ? err.message : "Invalid expression";
    }
  }

  function makeRow(raw: string, colorIdx?: number): PhasorRow {
    const id = nextRowId++;
    const color = ROW_PALETTE[(colorIdx ?? id - 1) % ROW_PALETTE.length]!;
    const row: PhasorRow = {
      id,
      raw,
      color,
      visible: true,
      sliderMin: -10,
      sliderMax: 10,
      sliderStep: 0.05,
      parsed: undefined,
      error: undefined,
    };
    parseRow(row);
    if (row.parsed?.kind === "assignment") {
      const val = row.parsed.evaluateScalar({});
      if (Number.isFinite(val)) {
        const bound = Math.max(5, Math.ceil(Math.abs(val) * 2));
        row.sliderMin = -bound;
        row.sliderMax = bound;
        row.sliderStep = bound >= 20 ? 0.2 : 0.05;
      }
    }
    return row;
  }

  // Default continuous rotating phasor inputs
  rows.push(
    makeRow("1.5*e^(j*2*pi*t)", 0),
    makeRow("0.9*e^(j*(4*pi*t + pi/3))", 1),
    makeRow("0.45*e^(-j*6*pi*t)", 2),
  );

  // ============================================================================
  // HEADER BAR
  // ============================================================================
  const header = element("div", undefined, "s3-pa-header");
  const titleGroup = element("div", undefined, "s3-pa-title-group");
  titleGroup.append(element("h3", "Vector Phasor Adder"));

  const toolbar = element("div", undefined, "plot-controls s3-pa-toolbar");

  const playBtn = element("button", "Pause");
  playBtn.type = "button";
  playBtn.addEventListener("click", () => {
    playing = !playing;
    lastTime = undefined;
    playBtn.textContent = playing ? "Pause" : "Play";
    schedule();
  });

  const resetTimeBtn = element("button", "Reset t");
  resetTimeBtn.type = "button";
  resetTimeBtn.addEventListener("click", () => {
    t = 0;
    timeSlider.value = "0";
    schedule();
  });

  const speedSel = element("select");
  speedSel.setAttribute("aria-label", "Phasor adder playback speed");
  for (const s of [0.25, 0.5, 1, 2]) {
    const opt = element("option", `${s}×`);
    opt.value = String(s);
    speedSel.append(opt);
  }
  speedSel.value = "1";
  speedSel.addEventListener("change", () => {
    speed = Number(speedSel.value);
  });

  const traceBtn = element("button", "Trace: On");
  traceBtn.type = "button";
  traceBtn.classList.add("active");
  traceBtn.addEventListener("click", () => {
    showTrace = !showTrace;
    traceBtn.textContent = showTrace ? "Trace: On" : "Trace: Off";
    traceBtn.classList.toggle("active", showTrace);
    schedule();
  });

  const circlesBtn = element("button", "Circles: On");
  circlesBtn.type = "button";
  circlesBtn.classList.add("active");
  circlesBtn.addEventListener("click", () => {
    showCircles = !showCircles;
    circlesBtn.textContent = showCircles ? "Circles: On" : "Circles: Off";
    circlesBtn.classList.toggle("active", showCircles);
    schedule();
  });

  const resBtn = element("button", "Resultant: On");
  resBtn.type = "button";
  resBtn.classList.add("active");
  resBtn.addEventListener("click", () => {
    showResultant = !showResultant;
    resBtn.textContent = showResultant ? "Resultant: On" : "Resultant: Off";
    resBtn.classList.toggle("active", showResultant);
    schedule();
  });

  const fullscreenBtn = element("button", "Fullscreen", "s3-keypad-toggle");
  fullscreenBtn.type = "button";
  function setFullscreen(next: boolean) {
    fullscreen = next;
    root.classList.toggle("is-fullscreen", fullscreen);
    fullscreenBtn.classList.toggle("active", fullscreen);
    fullscreenBtn.textContent = fullscreen ? "Exit Fullscreen" : "Fullscreen";
    fullscreenBtn.setAttribute(
      "aria-label",
      fullscreen ? "Exit fullscreen vector phasor adder" : "Fullscreen vector phasor adder",
    );
    schedule();
  }
  fullscreenBtn.addEventListener("click", () => setFullscreen(!fullscreen));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && fullscreen) {
      setFullscreen(false);
    }
  };
  window.addEventListener("keydown", onKeyDown);

  toolbar.append(playBtn, resetTimeBtn, speedSel, traceBtn, circlesBtn, resBtn, fullscreenBtn);
  header.append(titleGroup, toolbar);

  // ============================================================================
  // DESMOS-STYLE SPLIT BODY (Left: Expression List | Right: Phasor Plane + Output Graph)
  // ============================================================================
  const body = element("div", undefined, "s3-pa-body");

  // Left: Desmos Expression List
  const exprPane = element("div", undefined, "s3-pa-expr-pane");
  const exprList = element("div", undefined, "s3-pa-expr-list");

  const addRowBar = element("div", undefined, "s3-pa-add-bar");
  const addPhasorBtn = element("button", "+ Add phasor");
  addPhasorBtn.type = "button";
  addPhasorBtn.addEventListener("click", () => {
    const k = rows.filter(r => r.parsed?.kind !== "assignment").length + 1;
    const freq = k % 2 === 0 ? `-${k}*pi` : `${k}*pi`;
    const newRow = makeRow(`0.5*e^(j*${freq}*t)`);
    rows.push(newRow);
    renderExprRows(newRow.id);
    schedule();
  });

  const addSliderBtn = element("button", "+ Add slider");
  addSliderBtn.type = "button";
  addSliderBtn.addEventListener("click", () => {
    const used = new Set(
      rows
        .map(r => (r.parsed?.kind === "assignment" ? r.parsed.name : undefined))
        .filter((n): n is string => n !== undefined),
    );
    const candidates = ["a", "b", "c", "w", "f", "phi", "k", "m", "n"];
    let pick = candidates.find(c => !used.has(c));
    if (!pick) {
      let idx = 1;
      while (used.has(`p${idx}`)) idx++;
      pick = `p${idx}`;
    }
    const newRow = makeRow(`${pick} = 1`);
    rows.push(newRow);
    renderExprRows(newRow.id);
    schedule();
  });
  addRowBar.append(addPhasorBtn, addSliderBtn);

  const symBar = element("div", undefined, "s3-pa-sym-bar");
  for (const sym of [
    { label: "e^(j·)", insert: "e^(j*2*pi*t)" },
    { label: "∠", insert: "∠" },
    { label: "°", insert: "°" },
    { label: "π", insert: "pi" },
    { label: "t", insert: "t" },
  ]) {
    const b = element("button", sym.label, "s3-chip");
    b.type = "button";
    b.addEventListener("click", () => {
      const target = lastFocusedInput ?? (exprList.querySelector("input.s3-pa-input") as HTMLInputElement | null);
      if (!target) return;
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, start) + sym.insert + target.value.slice(end);
      target.focus();
      const caret = start + sym.insert.length;
      target.setSelectionRange(caret, caret);
      target.dispatchEvent(new Event("input", { bubbles: true }));
    });
    symBar.append(b);
  }

  const exprHint = element(
    "p",
    "Type complex phasors like 1.5*e^(j*2*pi*t), 2∠(3*t + 45°), or parameter sliders like a = 1.5.",
    "s3-pa-hint",
  );

  const pausedOutputBox = element("div", undefined, "s3-pa-paused-output");
  pausedOutputBox.hidden = true;
  const pausedOutputTitle = element("div", "Output at paused time", "s3-pa-paused-title");
  const pausedOutputVal = element("div", "", "s3-pa-paused-val");
  pausedOutputBox.append(pausedOutputTitle, pausedOutputVal);

  exprPane.append(exprList, pausedOutputBox, addRowBar, symBar, exprHint);

  // Right: Dual Synchronized Graph Stage
  const graphPane = element("div", undefined, "s3-pa-graph-pane");

  // Top: 2D Complex Plane
  const planeCard = element("div", undefined, "s3-pa-stage-box");
  const planeHead = element("div", undefined, "s3-pa-stage-head");
  planeHead.append(element("span", "Complex Phasor Plane (Re / Im)", "s3-pa-stage-title"));
  const planeNav = element("div", undefined, "plot-controls s3-mini-nav");
  const zoomInBtn = element("button", "Zoom in");
  zoomInBtn.type = "button";
  zoomInBtn.addEventListener("click", () => { zoom = Math.min(20, zoom * 1.35); schedule(); });
  const zoomOutBtn = element("button", "Zoom out");
  zoomOutBtn.type = "button";
  zoomOutBtn.addEventListener("click", () => { zoom = Math.max(0.15, zoom / 1.35); schedule(); });
  const resetViewBtn = element("button", "Reset view");
  resetViewBtn.type = "button";
  resetViewBtn.addEventListener("click", () => { zoom = 1; panX = 0; panY = 0; schedule(); });
  planeNav.append(zoomInBtn, zoomOutBtn, resetViewBtn);
  planeHead.append(planeNav);

  const planeCanvas = element("canvas");
  planeCanvas.className = "s3-pa-plane-canvas";
  planeCanvas.width = 600;
  planeCanvas.height = 380;

  // Time scrubber row
  const scrubRow = element("div", undefined, "s3-pa-scrub-row");
  const scrubLabel = element("label", "t = 0.00 s", "s3-inline-label");
  scrubLabel.htmlFor = "s3-pa-time";
  const timeSlider = element("input");
  timeSlider.id = "s3-pa-time";
  timeSlider.type = "range";
  timeSlider.min = "0";
  timeSlider.max = "4";
  timeSlider.step = "0.005";
  timeSlider.value = "0";
  timeSlider.addEventListener("input", () => {
    playing = false;
    playBtn.textContent = "Play";
    lastTime = undefined;
    t = Number(timeSlider.value);
    schedule();
  });
  scrubRow.append(scrubLabel, timeSlider);

  planeCard.append(planeHead, planeCanvas, scrubRow);

  // Bottom: Continuous Output Graph
  const outCard = element("div", undefined, "s3-pa-stage-box");
  const outHead = element("div", undefined, "s3-pa-stage-head");
  outHead.append(element("span", "Resultant Output Graph Z(t)", "s3-pa-stage-title"));
  const outTabs = element("div", undefined, "s3-seg-tabs");
  const outTabBtns: Record<OutputMode, HTMLButtonElement> = {
    "re-im": element("button", "Re & Im"),
    re: element("button", "Re{Z}"),
    im: element("button", "Im{Z}"),
    mag: element("button", "|Z|"),
  };
  (Object.entries(outTabBtns) as Array<[OutputMode, HTMLButtonElement]>).forEach(([mode, btn]) => {
    btn.type = "button";
    btn.classList.toggle("active", mode === outputMode);
    btn.addEventListener("click", () => {
      outputMode = mode;
      (Object.entries(outTabBtns) as Array<[OutputMode, HTMLButtonElement]>).forEach(([m, b]) => {
        b.classList.toggle("active", m === outputMode);
      });
      schedule();
    });
    outTabs.append(btn);
  });
  outHead.append(outTabs);

  const outCanvas = element("canvas");
  outCanvas.className = "s3-pa-output-canvas";
  outCanvas.width = 600;
  outCanvas.height = 190;

  outCard.append(outHead, outCanvas);
  graphPane.append(planeCard, outCard);
  body.append(exprPane, graphPane);
  root.append(header, body);

  // ============================================================================
  // EVALUATION HELPERS
  // ============================================================================
  function computeVarsMap(): { vars: Record<string, number>; definedNames: Set<string> } {
    const vars: Record<string, number> = {};
    const definedNames = new Set<string>();
    for (const row of rows) {
      if (row.parsed?.kind === "assignment") {
        const val = row.parsed.evaluateScalar(vars);
        if (Number.isFinite(val)) {
          vars[row.parsed.name] = val;
          definedNames.add(row.parsed.name);
        }
      }
    }
    return { vars, definedNames };
  }

  function evaluateActiveVectors(timeSec: number, vars: Readonly<Record<string, number>>) {
    const vectors: Array<{ row: PhasorRow; val: Complex }> = [];
    let sumRe = 0;
    let sumIm = 0;
    for (const row of rows) {
      if (!row.visible || row.parsed?.kind !== "expression") continue;
      const val = row.parsed.evaluate(timeSec, vars);
      if (Number.isFinite(val.re) && Number.isFinite(val.im)) {
        vectors.push({ row, val });
        sumRe += val.re;
        sumIm += val.im;
      }
    }
    return { vectors, total: { re: sumRe, im: sumIm } };
  }

  // Row DOM references for live value / missing-var updates without losing input focus
  const rowRefs = new Map<
    number,
    {
      previewEl: HTMLElement;
      statusEl: HTMLElement;
      missingEl: HTMLElement;
      valueEl: HTMLElement;
      errEl: HTMLElement;
    }
  >();

  function renderExprRows(focusRowId?: number) {
    exprList.replaceChildren();
    rowRefs.clear();
    const { vars, definedNames } = computeVarsMap();

    rows.forEach((row, index) => {
      const card = element("div", undefined, "s3-pa-row");

      const gutter = element("div", undefined, "s3-pa-gutter");
      const numEl = element("span", String(index + 1), "s3-pa-row-num");
      const swatch = element("button", undefined, "s3-pa-swatch");
      swatch.type = "button";
      swatch.setAttribute("aria-label", `Toggle phasor ${index + 1} visibility`);
      swatch.style.setProperty("--swatch-color", row.color);
      swatch.classList.toggle("is-off", !row.visible);
      if (row.parsed?.kind === "assignment") {
        swatch.disabled = true;
        swatch.classList.add("is-param");
      } else {
        swatch.addEventListener("click", () => {
          row.visible = !row.visible;
          swatch.classList.toggle("is-off", !row.visible);
          schedule();
        });
      }
      gutter.append(numEl, swatch);

      const main = element("div", undefined, "s3-pa-row-main");
      const inputLine = element("div", undefined, "s3-pa-input-line");

      const input = element("input") as HTMLInputElement;
      input.type = "text";
      input.className = "s3-pa-input";
      input.value = row.raw;
      input.placeholder = "e.g. 1.5*e^(j*2*pi*t) or a = 1";
      input.setAttribute("aria-label", `Expression row ${index + 1}`);
      input.addEventListener("focus", () => {
        lastFocusedInput = input;
      });

      const statusEl = element("span", row.error ? "!" : "✓", `s3-valid-mark ${row.error ? "err" : "ok"}`);
      const delBtn = element("button", "×", "s3-pa-del");
      delBtn.type = "button";
      delBtn.setAttribute("aria-label", `Remove row ${index + 1}`);
      delBtn.addEventListener("click", () => {
        const idx = rows.findIndex(r => r.id === row.id);
        if (idx >= 0) rows.splice(idx, 1);
        renderExprRows();
        schedule();
      });

      inputLine.append(input, statusEl, delBtn);

      const previewEl = element("div", undefined, "s3-pa-preview");
      const valueEl = element("div", undefined, "s3-pa-row-val");
      valueEl.hidden = true;
      const missingEl = element("div", undefined, "s3-pa-missing");
      const errEl = element("p", row.error ?? "", "s3-inline-err");

      // Slider controls if assignment row
      const sliderWrap = element("div", undefined, "s3-pa-slider-wrap");
      const sliderRange = element("input") as HTMLInputElement;
      sliderRange.type = "range";
      sliderRange.min = String(row.sliderMin);
      sliderRange.max = String(row.sliderMax);
      sliderRange.step = String(row.sliderStep);

      const sliderBoundsRow = element("div", undefined, "s3-pa-bounds");
      const minIn = element("input") as HTMLInputElement;
      minIn.type = "number";
      minIn.value = String(row.sliderMin);
      minIn.setAttribute("aria-label", "Slider minimum");
      const maxIn = element("input") as HTMLInputElement;
      maxIn.type = "number";
      maxIn.value = String(row.sliderMax);
      maxIn.setAttribute("aria-label", "Slider maximum");
      sliderBoundsRow.append(minIn, sliderRange, maxIn);
      sliderWrap.append(sliderBoundsRow);

      function syncRowMeta() {
        const { vars: latestVars, definedNames: latestDefined } = computeVarsMap();
        const hasErr = Boolean(row.error);
        statusEl.textContent = hasErr ? "!" : "✓";
        statusEl.className = `s3-valid-mark ${hasErr ? "err" : "ok"}`;
        errEl.textContent = row.error ?? "";

        if (!hasErr && row.parsed?.kind === "expression") {
          const tex = formatPhasorPreview(row.raw);
          renderLatex(previewEl, tex, false);
          previewEl.hidden = false;
        } else {
          previewEl.hidden = true;
        }

        // Missing variable slider prompt chips (Desmos behavior)
        missingEl.replaceChildren();
        if (row.parsed) {
          const missing = row.parsed.referencedVars.filter(v => !latestDefined.has(v));
          for (const mVar of missing) {
            const addBtn = element("button", `Add slider: ${mVar}`, "s3-chip");
            addBtn.type = "button";
            addBtn.addEventListener("click", () => {
              const idx = rows.findIndex(r => r.id === row.id);
              const sliderRow = makeRow(`${mVar} = 1`);
              rows.splice(Math.max(0, idx), 0, sliderRow);
              renderExprRows();
              schedule();
            });
            missingEl.append(addBtn);
          }
        }

        if (row.parsed?.kind === "assignment") {
          sliderWrap.hidden = false;
          const val = row.parsed.evaluateScalar(latestVars);
          if (Number.isFinite(val)) {
            if (val < row.sliderMin) {
              row.sliderMin = Math.floor(val - 2);
              minIn.value = String(row.sliderMin);
              sliderRange.min = String(row.sliderMin);
            }
            if (val > row.sliderMax) {
              row.sliderMax = Math.ceil(val + 2);
              maxIn.value = String(row.sliderMax);
              sliderRange.max = String(row.sliderMax);
            }
            sliderRange.value = String(val);
          }
        } else {
          sliderWrap.hidden = true;
        }
      }

      input.addEventListener("input", () => {
        const prevKind = row.parsed?.kind;
        row.raw = input.value;
        parseRow(row);
        if (prevKind !== row.parsed?.kind) {
          swatch.disabled = row.parsed?.kind === "assignment";
          swatch.classList.toggle("is-param", row.parsed?.kind === "assignment");
        }
        syncRowMeta();
        schedule();
      });

      sliderRange.addEventListener("input", () => {
        if (row.parsed?.kind !== "assignment") return;
        const val = Number(sliderRange.value);
        row.raw = `${row.parsed.name} = ${fmt(val)}`;
        input.value = row.raw;
        parseRow(row);
        schedule();
      });

      minIn.addEventListener("change", () => {
        const v = Number(minIn.value);
        if (Number.isFinite(v) && v < row.sliderMax) {
          row.sliderMin = v;
          sliderRange.min = String(v);
        }
      });
      maxIn.addEventListener("change", () => {
        const v = Number(maxIn.value);
        if (Number.isFinite(v) && v > row.sliderMin) {
          row.sliderMax = v;
          sliderRange.max = String(v);
        }
      });

      main.append(inputLine, previewEl, sliderWrap, missingEl, valueEl, errEl);
      card.append(gutter, main);
      exprList.append(card);

      rowRefs.set(row.id, { previewEl, statusEl, missingEl, valueEl, errEl });
      syncRowMeta();

      // Suppress unused local warnings on initial loop
      void vars;
      void definedNames;

      if (focusRowId === row.id) {
        queueMicrotask(() => input.focus());
      }
    });
  }

  renderExprRows();

  // ============================================================================
  // PAN & ZOOM ON 2D PLANE
  // ============================================================================
  planeCanvas.addEventListener("pointerdown", e => {
    panning = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    origPanX = panX;
    origPanY = panY;
    planeCanvas.setPointerCapture(e.pointerId);
  });
  planeCanvas.addEventListener("pointermove", e => {
    if (!panning) return;
    const scale = Math.min(planeW, planeH) * 0.16 * zoom;
    panX = origPanX - (e.clientX - panStartX) / Math.max(1, scale);
    panY = origPanY + (e.clientY - panStartY) / Math.max(1, scale);
    schedule();
  });
  planeCanvas.addEventListener("pointerup", () => { panning = false; });
  planeCanvas.addEventListener("pointercancel", () => { panning = false; });
  const zoomGuard = attachClickZoomGuard(planeCanvas);
  planeCanvas.addEventListener("wheel", e => {
    if (!fullscreen && !zoomGuard.isActive()) return;
    e.preventDefault();
    zoom = Math.max(0.15, Math.min(20, zoom * (e.deltaY < 0 ? 1.15 : 0.87)));
    schedule();
  }, { passive: false });

  // ============================================================================
  // RENDER LOOP (60fps)
  // ============================================================================
  function renderPlane(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    vars: Readonly<Record<string, number>>,
    vectors: ReadonlyArray<{ row: PhasorRow; val: Complex }>,
    total: Complex,
  ) {
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue("--ink").trim() || "#17283b";
    const muted = css.getPropertyValue("--muted").trim() || "#465b70";
    const border = css.getPropertyValue("--border").trim() || "#c9d4df";
    const traceCol = css.getPropertyValue("--trace").trim() || "#087a75";

    ctx.clearRect(0, 0, w, h);

    const baseScale = Math.min(w, h) * 0.16 * zoom;
    const sx = (vx: number) => w / 2 + (vx - panX) * baseScale;
    const sy = (vy: number) => h / 2 - (vy - panY) * baseScale;

    // Visible world bounds for Desmos grid
    const xMin = panX - w / (2 * baseScale);
    const xMax = panX + w / (2 * baseScale);
    const yMin = panY - h / (2 * baseScale);
    const yMax = panY + h / (2 * baseScale);

    // Grid lines & ticks
    const step = niceStep(Math.max(xMax - xMin, yMax - yMin), 7);
    ctx.font = "11px system-ui";
    ctx.lineWidth = 1;
    ctx.strokeStyle = border;
    ctx.fillStyle = muted;

    ctx.beginPath();
    for (let xv = Math.ceil(xMin / step) * step; xv <= xMax + step * 1e-6; xv += step) {
      const px = sx(xv);
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
    }
    for (let yv = Math.ceil(yMin / step) * step; yv <= yMax + step * 1e-6; yv += step) {
      const py = sy(yv);
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
    }
    ctx.stroke();

    // Principal Re/Im axes
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    if (yMin <= 0 && yMax >= 0) {
      const py0 = sy(0);
      ctx.moveTo(0, py0);
      ctx.lineTo(w, py0);
    }
    if (xMin <= 0 && xMax >= 0) {
      const px0 = sx(0);
      ctx.moveTo(px0, 0);
      ctx.lineTo(px0, h);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Tick labels along axes
    const labelY = Math.min(h - 14, Math.max(14, sy(0) + 14));
    const labelX = Math.min(w - 28, Math.max(28, sx(0) - 6));
    for (let xv = Math.ceil(xMin / step) * step; xv <= xMax + step * 1e-6; xv += step) {
      if (Math.abs(xv) < 1e-9) continue;
      ctx.textAlign = "center";
      ctx.fillText(fmt(xv), sx(xv), labelY);
    }
    for (let yv = Math.ceil(yMin / step) * step; yv <= yMax + step * 1e-6; yv += step) {
      if (Math.abs(yv) < 1e-9) continue;
      ctx.textAlign = "right";
      ctx.fillText(`${fmt(yv)}j`, labelX, sy(yv) + 4);
    }

    // Optional path trace over trailing continuous window [max(0, t - 4), t]
    if (showTrace && vectors.length > 0) {
      const traceSpan = 4.0;
      const tStart = Math.max(0, t - traceSpan);
      const steps = 260;
      ctx.strokeStyle = traceCol;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= steps; i++) {
        const tau = tStart + (i / steps) * (t - tStart);
        let rx = 0;
        let ry = 0;
        for (const item of vectors) {
          const z = item.row.parsed!.kind === "expression" ? item.row.parsed!.evaluate(tau, vars) : { re: 0, im: 0 };
          if (Number.isFinite(z.re) && Number.isFinite(z.im)) {
            rx += z.re;
            ry += z.im;
          }
        }
        const px = sx(rx);
        const py = sy(ry);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Tip-to-tail phasors + circles
    let curX = 0;
    let curY = 0;
    for (const item of vectors) {
      const nx = curX + item.val.re;
      const ny = curY + item.val.im;
      const cxPx = sx(curX);
      const cyPx = sy(curY);
      const nxPx = sx(nx);
      const nyPx = sy(ny);
      const mag = Math.hypot(item.val.re, item.val.im);
      const rPx = mag * baseScale;

      if (showCircles && rPx > 1.5) {
        ctx.strokeStyle = item.row.color;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cxPx, cyPx, rPx, 0, TAU);
        ctx.stroke();
      }

      if (rPx > 1) {
        ctx.strokeStyle = item.row.color;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cxPx, cyPx);
        ctx.lineTo(nxPx, nyPx);
        ctx.stroke();
        drawArrowhead(ctx, cxPx, cyPx, nxPx, nyPx, item.row.color, 9);
      }

      curX = nx;
      curY = ny;
    }
    ctx.globalAlpha = 1;

    // Resultant vector from origin (0, 0) to tip Z(t)
    if (showResultant && vectors.length > 0) {
      const ox = sx(0);
      const oy = sy(0);
      const tx = sx(total.re);
      const ty = sy(total.im);
      const rLen = Math.hypot(tx - ox, ty - oy);
      if (rLen > 2) {
        ctx.strokeStyle = ink;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        drawArrowhead(ctx, ox, oy, tx, ty, ink, 8);
        ctx.globalAlpha = 1;
      }
    }

    // Active tip marker
    if (vectors.length > 0) {
      const tx = sx(total.re);
      const ty = sy(total.im);
      ctx.fillStyle = "rgba(217, 119, 6, 0.25)";
      ctx.beginPath();
      ctx.arc(tx, ty, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#d97706";
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, TAU);
      ctx.fill();
    }
  }

  function renderOutputGraph(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    vars: Readonly<Record<string, number>>,
    activeRows: ReadonlyArray<PhasorRow>,
    totalNow: Complex,
  ) {
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue("--ink").trim() || "#17283b";
    const muted = css.getPropertyValue("--muted").trim() || "#465b70";
    const border = css.getPropertyValue("--border").trim() || "#c9d4df";
    const traceCol = css.getPropertyValue("--trace").trim() || "#087a75";

    ctx.clearRect(0, 0, w, h);

    const left = 52;
    const right = 14;
    const top = 12;
    const bottom = 26;
    const plotW = Math.max(20, w - left - right);
    const plotH = Math.max(20, h - top - bottom);

    const winSpan = 4.0;
    const tMin = Math.max(0, t - 3.0);
    const tMax = tMin + winSpan;
    const sampleCount = 260;

    const reVals = new Float64Array(sampleCount);
    const imVals = new Float64Array(sampleCount);
    const magVals = new Float64Array(sampleCount);

    let yLo = 0;
    let yHi = 0;

    for (let i = 0; i < sampleCount; i++) {
      const tau = tMin + (i / (sampleCount - 1)) * winSpan;
      let rx = 0;
      let ry = 0;
      for (const row of activeRows) {
        if (row.parsed?.kind !== "expression") continue;
        const z = row.parsed.evaluate(tau, vars);
        if (Number.isFinite(z.re) && Number.isFinite(z.im)) {
          rx += z.re;
          ry += z.im;
        }
      }
      const mag = Math.hypot(rx, ry);
      reVals[i] = rx;
      imVals[i] = ry;
      magVals[i] = mag;

      if (outputMode === "re" || outputMode === "re-im") {
        if (rx < yLo) yLo = rx;
        if (rx > yHi) yHi = rx;
      }
      if (outputMode === "im" || outputMode === "re-im") {
        if (ry < yLo) yLo = ry;
        if (ry > yHi) yHi = ry;
      }
      if (outputMode === "mag") {
        if (mag < yLo) yLo = mag;
        if (mag > yHi) yHi = mag;
      }
    }

    if (yHi - yLo < 1e-6) {
      yLo -= 1;
      yHi += 1;
    } else {
      const pad = (yHi - yLo) * 0.12;
      yLo -= pad;
      yHi += pad;
    }

    const toPx = (tau: number) => left + ((tau - tMin) / winSpan) * plotW;
    const toPy = (val: number) => top + ((yHi - val) / (yHi - yLo)) * plotH;

    // Grid & ticks
    ctx.font = "11px system-ui";
    ctx.lineWidth = 1;
    ctx.strokeStyle = border;
    ctx.fillStyle = muted;

    const xStep = niceStep(winSpan, 6);
    ctx.beginPath();
    for (let tv = Math.ceil(tMin / xStep) * xStep; tv <= tMax + xStep * 1e-6; tv += xStep) {
      const px = toPx(tv);
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + plotH);
      ctx.textAlign = "center";
      ctx.fillText(`${fmt(tv)}s`, px, top + plotH + 16);
    }

    const yStep = niceStep(yHi - yLo, 4);
    for (let yv = Math.ceil(yLo / yStep) * yStep; yv <= yHi + yStep * 1e-6; yv += yStep) {
      const py = toPy(yv);
      ctx.moveTo(left, py);
      ctx.lineTo(left + plotW, py);
      ctx.textAlign = "right";
      ctx.fillText(fmt(yv), left - 6, py + 4);
    }
    ctx.stroke();

    // Zero baseline
    if (yLo <= 0 && yHi >= 0) {
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      const py0 = toPy(0);
      ctx.moveTo(left, py0);
      ctx.lineTo(left + plotW, py0);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, plotW, plotH);
    ctx.clip();

    const drawCurve = (vals: Float64Array, color: string, dashed = false) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = dashed ? 1.8 : 2.2;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.beginPath();
      for (let i = 0; i < sampleCount; i++) {
        const tau = tMin + (i / (sampleCount - 1)) * winSpan;
        const px = toPx(tau);
        const py = toPy(vals[i]!);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (outputMode === "re-im" || outputMode === "re") {
      drawCurve(reVals, traceCol, false);
    }
    if (outputMode === "re-im" || outputMode === "im") {
      drawCurve(imVals, "#d97706", outputMode === "re-im");
    }
    if (outputMode === "mag") {
      drawCurve(magVals, "#2563eb", false);
    }

    // Current time cursor line
    const cursorX = toPx(t);
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cursorX, top);
    ctx.lineTo(cursorX, top + plotH);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Highlight dots at current time t
    if (outputMode === "re-im" || outputMode === "re") {
      ctx.fillStyle = traceCol;
      ctx.beginPath();
      ctx.arc(cursorX, toPy(totalNow.re), 3.8, 0, TAU);
      ctx.fill();
    }
    if (outputMode === "re-im" || outputMode === "im") {
      ctx.fillStyle = "#d97706";
      ctx.beginPath();
      ctx.arc(cursorX, toPy(totalNow.im), 3.8, 0, TAU);
      ctx.fill();
    }
    if (outputMode === "mag") {
      ctx.fillStyle = "#2563eb";
      ctx.beginPath();
      ctx.arc(cursorX, toPy(Math.hypot(totalNow.re, totalNow.im)), 3.8, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  function render(now: number) {
    frame = 0;
    if (disposed || !active || document.hidden) return;

    if (playing) {
      if (lastTime !== undefined) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        t += dt * speed * 0.5;
        if (t > Number(timeSlider.max)) {
          timeSlider.max = String(Math.ceil(t + 4));
        }
        timeSlider.value = String(t);
      }
      lastTime = now;
    }

    scrubLabel.textContent = `t = ${t.toFixed(2)} s`;

    const { vars } = computeVarsMap();
    const { vectors, total } = evaluateActiveVectors(t, vars);
    const activeExprRows = vectors.map(v => v.row);

    // Keep inputs static during playback; show per-row and resultant outputs below inputs only when paused
    if (playing) {
      if (!pausedOutputBox.hidden) pausedOutputBox.hidden = true;
      for (const row of rows) {
        const ref = rowRefs.get(row.id);
        if (ref && !ref.valueEl.hidden) ref.valueEl.hidden = true;
      }
    } else {
      for (const row of rows) {
        const ref = rowRefs.get(row.id);
        if (!ref) continue;
        if (row.parsed?.kind === "expression") {
          const val = row.parsed.evaluate(t, vars);
          if (Number.isFinite(val.re) && Number.isFinite(val.im)) {
            const r = Math.hypot(val.re, val.im);
            const deg = (Math.atan2(val.im, val.re) * 180) / Math.PI;
            ref.valueEl.textContent = `${fmt(val.re)} ${val.im < 0 ? "-" : "+"} ${fmt(Math.abs(val.im))}j · |v| = ${fmt(r)} ∠ ${fmt(deg)}°`;
            ref.valueEl.hidden = false;
          } else {
            ref.valueEl.hidden = true;
          }
        } else {
          ref.valueEl.hidden = true;
        }
      }

      const totalMag = Math.hypot(total.re, total.im);
      const totalDeg = (Math.atan2(total.im, total.re) * 180) / Math.PI;
      const imSign = total.im < 0 ? "-" : "+";
      pausedOutputTitle.textContent = `Output at t = ${t.toFixed(2)} s`;
      pausedOutputVal.textContent = `Z(t) = ${fmt(total.re)} ${imSign} ${fmt(Math.abs(total.im))}j  ·  |Z| = ${fmt(totalMag)} ∠ ${fmt(totalDeg)}°`;
      pausedOutputBox.hidden = false;
    }

    const ratio = Math.min(3, devicePixelRatio || 1);

    // Draw 2D Plane
    const pCtx = planeCanvas.getContext("2d");
    if (pCtx && planeW > 10 && planeH > 10) {
      const pw = Math.round(planeW * ratio);
      const ph = Math.round(planeH * ratio);
      if (planeCanvas.width !== pw || planeCanvas.height !== ph) {
        planeCanvas.width = pw;
        planeCanvas.height = ph;
      }
      pCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      renderPlane(pCtx, planeW, planeH, vars, vectors, total);
    }

    // Draw Output Graph
    const oCtx = outCanvas.getContext("2d");
    if (oCtx && outW > 10 && outH > 10) {
      const ow = Math.round(outW * ratio);
      const oh = Math.round(outH * ratio);
      if (outCanvas.width !== ow || outCanvas.height !== oh) {
        outCanvas.width = ow;
        outCanvas.height = oh;
      }
      oCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      renderOutputGraph(oCtx, outW, outH, vars, activeExprRows, total);
    }

    if (playing) schedule();
  }

  function schedule() {
    if (!frame && !disposed && active && !document.hidden) {
      frame = requestAnimationFrame(render);
    }
  }

  const resizePlane = new ResizeObserver(([entry]) => {
    if (!entry) return;
    planeW = Math.max(240, entry.contentRect.width);
    planeH = Math.max(200, entry.contentRect.height);
    schedule();
  });
  resizePlane.observe(planeCanvas);

  const resizeOut = new ResizeObserver(([entry]) => {
    if (!entry) return;
    outW = Math.max(240, entry.contentRect.width);
    outH = Math.max(130, entry.contentRect.height);
    schedule();
  });
  resizeOut.observe(outCanvas);

  return {
    root,
    setVisible(visible: boolean) {
      root.hidden = !visible;
      active = visible;
      if (!active) {
        if (fullscreen) setFullscreen(false);
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = undefined;
      } else {
        lastTime = undefined;
        schedule();
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      zoomGuard.dispose();
      resizePlane.disconnect();
      resizeOut.disconnect();
    },
  };
}
