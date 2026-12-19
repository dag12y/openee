export interface CourseMindMapLabLink {
  slug: string;
  label: string;
}

export interface CourseMindMapNode {
  id: string;
  level: 0 | 1 | 2 | 3;
  side?: "left" | "right";
  badge?: string;
  title: string;
  subtitle?: string;
  details?: readonly string[];
  labs?: readonly CourseMindMapLabLink[];
  children?: readonly CourseMindMapNode[];
}

export const COURSE_OUTLINE_TREE: CourseMindMapNode = {
  id: "root",
  level: 0,
  badge: "ECEG-3174",
  title: "Communication Systems",
  subtitle: "AAU ECE · End-to-End Curriculum",
  children: [
    {
      id: "part-1",
      level: 1,
      side: "left",
      badge: "Part I",
      title: "Revision",
      subtitle: "1 Chapter · Foundations",
      children: [
        {
          id: "ch-1",
          level: 2,
          badge: "Chapter 1",
          title: "Foundations of Communication Systems",
          subtitle: "Signals, random processes & noise",
          children: [
            {
              id: "ch-1-evo",
              level: 3,
              title: "Evolution",
              details: ["Telegraph & telephony", "Cellular & satellite", "IoT & sensor networks"],
            },
            {
              id: "ch-1-elem",
              level: 3,
              title: "Core System Elements",
              details: ["Information source & transmitter", "Channel impairments & receiver"],
            },
            {
              id: "ch-1-diag",
              level: 3,
              title: "System Block Diagrams",
              details: ["Analog transmission chain", "Digital transmission chain"],
            },
            {
              id: "ch-1-math",
              level: 3,
              title: "Math Tools Review",
              details: ["Frequency-domain analysis", "Signals & LTI systems"],
              labs: [
                { slug: "signals", label: "Signals" },
                { slug: "fourier-series", label: "Fourier Series" },
                { slug: "fourier-transform", label: "Fourier Transform" },
                { slug: "lti", label: "LTI Systems" },
              ],
            },
            {
              id: "ch-1-rand",
              level: 3,
              title: "Random Processes",
              details: ["Definitions & ensemble stats", "Autocorrelation & PSD"],
              labs: [{ slug: "random-processes", label: "Random Processes" }],
            },
            {
              id: "ch-1-noise",
              level: 3,
              title: "Noise Basics",
              details: ["Gaussian & thermal noise", "White vs. colored noise"],
              labs: [{ slug: "spectral-noise", label: "Spectral Noise" }],
            },
          ],
        },
      ],
    },
    {
      id: "part-2",
      level: 1,
      side: "left",
      badge: "Part II",
      title: "Analog Communication",
      subtitle: "3 Chapters · 40% Tests",
      children: [
        {
          id: "ch-2",
          level: 2,
          badge: "Chapter 2",
          title: "Amplitude Modulation",
          subtitle: "AM, DSB-SC, SSB, VSB & detection",
          children: [
            {
              id: "ch-2-need",
              level: 3,
              title: "Need for Modulation",
              details: ["Spectrum translation", "Bandwidth & antenna trade-offs"],
            },
            {
              id: "ch-2-schemes",
              level: 3,
              title: "Modulation Schemes",
              details: ["Conventional AM, DSB-SC", "SSB & VSB sidebands"],
              labs: [
                { slug: "conventional-am", label: "Conventional AM" },
                { slug: "dsb-sc", label: "DSB-SC" },
                { slug: "ssb", label: "SSB" },
                { slug: "vsb", label: "VSB" },
              ],
            },
            {
              id: "ch-2-perf",
              level: 3,
              title: "Performance & Power",
              details: ["Modulation index μ", "Spectral efficiency & carrier power"],
            },
            {
              id: "ch-2-demod",
              level: 3,
              title: "Demodulation",
              details: ["Envelope detector", "Synchronous / Costas loop"],
            },
            {
              id: "ch-2-lim",
              level: 3,
              title: "Limitations & Examples",
              details: ["Overmodulation distortion", "AM radio, SSB aviation, VSB TV"],
            },
          ],
        },
        {
          id: "ch-3",
          level: 2,
          badge: "Chapter 3",
          title: "Angle Modulation",
          subtitle: "FM, PM, Carson's rule & PLL",
          children: [
            {
              id: "ch-3-types",
              level: 3,
              title: "FM & PM Modulation",
              details: ["Instantaneous phase & frequency", "Modulation index β"],
              labs: [{ slug: "fm-pm", label: "FM & PM" }],
            },
            {
              id: "ch-3-perf",
              level: 3,
              title: "Sideband Spectrum",
              details: ["Index β effects on Bessel terms", "Carson's bandwidth rule"],
            },
            {
              id: "ch-3-demod",
              level: 3,
              title: "Demodulation & Emphasis",
              details: ["FM discriminator & PLL tracking", "Pre-emphasis & de-emphasis"],
            },
            {
              id: "ch-3-ex",
              level: 3,
              title: "Practical Examples",
              details: ["FM broadcast radio", "Walkie-talkies & two-way radios"],
            },
          ],
        },
        {
          id: "ch-4",
          level: 2,
          badge: "Chapter 4",
          title: "Analog Receiver Performance",
          subtitle: "AWGN, Superhet & Noise FOM",
          children: [
            {
              id: "ch-4-awgn",
              level: 3,
              title: "AWGN & Superheterodyne",
              details: ["Bandlimited noise Pn = N₀ Bₜ", "Pre-/post-detection SNR & IF tuning"],
              labs: [
                { slug: "awgn-channel-fidelity", label: "AWGN & Fidelity" },
                { slug: "superhet-snr-chain", label: "Superhet SNR" },
              ],
            },
            {
              id: "ch-4-am",
              level: 3,
              title: "Noise in AM / DSB / SSB",
              details: ["Envelope penalty F = μ²/(2+μ²)", "Coherent DSB-SC & SSB (F = 1)"],
              labs: [
                { slug: "analog-noise-fom", label: "Ch 4 Noise FOM" },
                { slug: "am-comparison", label: "AM Comparison" },
              ],
            },
            {
              id: "ch-4-fm",
              level: 3,
              title: "Noise in FM & Threshold",
              details: ["Parabolic PSD & F = (3/2)D²", "Rice click-noise threshold cliff"],
              labs: [{ slug: "analog-noise-fom", label: "FM Threshold" }],
            },
          ],
        },
      ],
    },
    {
      id: "part-3",
      level: 1,
      side: "right",
      badge: "Part III",
      title: "Digital Communication",
      subtitle: "2 Chapters · Conversion & Detection",
      children: [
        {
          id: "ch-5",
          level: 2,
          badge: "Chapter 5",
          title: "Digital Signal & Modulation",
          subtitle: "Sampling, PCM, pulse & passband",
          children: [
            {
              id: "ch-5-conv",
              level: 3,
              title: "Sampling & Quantization",
              details: ["Nyquist sampling & aliasing", "Quantization error & SQNR"],
              labs: [
                { slug: "ch5-sampling-pulse", label: "Sampling & Aliasing" },
                { slug: "ch5-quantization-pcm", label: "Quantization & SQNR" },
              ],
            },
            {
              id: "ch-5-code",
              level: 3,
              title: "PCM & Baseband Line Coding",
              details: ["Companding & PCM bit rates", "NRZ, RZ, AMI, Manchester & RC"],
              labs: [
                { slug: "ch5-quantization-pcm", label: "PCM Encoding" },
                { slug: "ch5-line-coding", label: "Line Coding" },
              ],
            },
            {
              id: "ch-5-pulse",
              level: 3,
              title: "Analog Pulse Modulation",
              details: ["PAM, PWM & PPM baseband waves"],
              labs: [{ slug: "ch5-sampling-pulse", label: "PAM / PWM / PPM" }],
            },
            {
              id: "ch-5-pass",
              level: 3,
              title: "Passband & Constellations",
              details: ["OOK, BPSK, BFSK, M-PSK & M-QAM"],
              labs: [{ slug: "ch5-passband-constellations", label: "Ch 5 Constellations" }],
            },
          ],
        },
        {
          id: "ch-6",
          level: 2,
          badge: "Chapter 6",
          title: "Digital Reception & Performance",
          subtitle: "Matched filters, BER & AWGN",
          children: [
            {
              id: "ch-6-det",
              level: 3,
              title: "Detection & Filtering",
              details: ["Coherent vs. non-coherent", "Matched filter & thresholding"],
              labs: [{ slug: "signal-channel-tools", label: "Channel Tools" }],
            },
            {
              id: "ch-6-perf",
              level: 3,
              title: "AWGN & BER Performance",
              details: ["ASK / FSK / PSK error curves", "Bandwidth–power trade-offs"],
            },
            {
              id: "ch-6-ex",
              level: 3,
              title: "Real-World Systems",
              details: ["ASK/OOK (RFID, remotes)", "FSK (Bluetooth) & PSK/QAM (Wi-Fi, 5G)"],
            },
          ],
        },
      ],
    },
    {
      id: "part-4",
      level: 1,
      side: "right",
      badge: "Part IV",
      title: "Communication Networks",
      subtitle: "1 Chapter · Capacity & Modern Tech",
      children: [
        {
          id: "ch-7",
          level: 2,
          badge: "Chapter 7",
          title: "Networks & Modern Systems",
          subtitle: "Multiplexing, Shannon limit & 5G/6G",
          children: [
            {
              id: "ch-7-net",
              level: 3,
              title: "System vs. Network",
              details: ["Point-to-point links", "Multi-user / multi-node topologies"],
            },
            {
              id: "ch-7-mux",
              level: 3,
              title: "Resource Sharing",
              details: ["FDM, TDM, CDM & SDM access schemes"],
            },
            {
              id: "ch-7-chan",
              level: 3,
              title: "Channels & Impairments",
              details: ["Wired vs. wireless media", "Path loss, distortion, multipath & SNR"],
            },
            {
              id: "ch-7-shan",
              level: 3,
              title: "Shannon Capacity Limit",
              details: ["C = B log₂(1 + SNR)", "Bandwidth & power trade-offs"],
            },
            {
              id: "ch-7-tech",
              level: 3,
              title: "Modern Technologies",
              details: ["Cellular 4G/5G/6G, Wi-Fi, Bluetooth", "Satellite, broadcast, Ethernet, fiber"],
            },
          ],
        },
      ],
    },
  ],
};

interface PositionedNode {
  data: CourseMindMapNode;
  parentId: string | null;
  side: "center" | "left" | "right";
  x: number;
  y: number;
  w: number;
  h: number;
  expanded: boolean;
  hasExpandableContent: boolean;
}

interface TreeEdge {
  from: PositionedNode;
  to: PositionedNode;
  accent: boolean;
}

export interface CourseMindMapController {
  expandAll: () => void;
  collapseAll: () => void;
  fitView: () => void;
  dispose: () => void;
}

export interface CourseMindMapOptions {
  fullPage?: boolean;
  interactive?: boolean;
  onStatusChange?: (summary: string) => void;
}

function measureNodeBox(node: CourseMindMapNode, expanded: boolean): { w: number; h: number } {
  if (node.level === 0) return { w: 236, h: 66 };
  if (node.level === 1) return { w: 196, h: 52 };
  if (node.level === 2) return { w: 234, h: 56 };
  const detailsCount = expanded ? (node.details?.length ?? 0) : 0;
  const labsCount = expanded ? (node.labs?.length ?? 0) : 0;
  const labRows = labsCount > 0 ? Math.ceil(labsCount / 2) : 0;
  const extraH = expanded ? detailsCount * 18 + labRows * 27 + 22 : 0;
  return { w: expanded ? 246 : 206, h: 38 + extraH };
}

function collectExpandableIds(node: CourseMindMapNode, out: Set<string>) {
  if ((node.children && node.children.length > 0) || (node.details && node.details.length > 0) || (node.labs && node.labs.length > 0)) {
    out.add(node.id);
  }
  if (node.children) {
    for (const child of node.children) collectExpandableIds(child, out);
  }
}

export function mountCourseMindMap(
  host: HTMLElement,
  options: CourseMindMapOptions = {},
): CourseMindMapController {
  const interactive = options.interactive ?? true;
  const expandedIds = new Set<string>(["root"]);

  const stage = document.createElement("div");
  stage.className = `cm-stage${options.fullPage ? " cm-stage-full" : ""}${interactive ? "" : " cm-stage-static"}`;

  const viewport = document.createElement("div");
  viewport.className = "cm-viewport";

  const world = document.createElement("div");
  world.className = "cm-world";

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("cm-edges-svg");
  svg.setAttribute("aria-hidden", "true");

  const nodesLayer = document.createElement("div");
  nodesLayer.className = "cm-nodes-layer";

  world.append(svg, nodesLayer);
  viewport.append(world);

  // Floating HUD controls (only in interactive mode)
  const hudTopLeft = document.createElement("div");
  hudTopLeft.className = "cm-hud-label";
  hudTopLeft.innerHTML = interactive
    ? `<span class="cm-hud-dot" aria-hidden="true"></span><span>CURRICULUM FLOW · TOUCH NODE TO EXPAND</span>`
    : `<span class="cm-hud-dot" aria-hidden="true"></span><span>ECEG-3174 · CURRICULUM OVERVIEW</span>`;

  const hudControls = document.createElement("div");
  hudControls.className = "cm-hud-controls";

  const btnExpandAll = document.createElement("button");
  btnExpandAll.type = "button";
  btnExpandAll.className = "cm-hud-btn";
  btnExpandAll.textContent = "Expand All";

  const btnCollapseAll = document.createElement("button");
  btnCollapseAll.type = "button";
  btnCollapseAll.className = "cm-hud-btn";
  btnCollapseAll.textContent = "Collapse";

  const btnZoomOut = document.createElement("button");
  btnZoomOut.type = "button";
  btnZoomOut.className = "cm-hud-btn cm-hud-icon";
  btnZoomOut.textContent = "−";
  btnZoomOut.setAttribute("aria-label", "Zoom out mind map");

  const btnZoomIn = document.createElement("button");
  btnZoomIn.type = "button";
  btnZoomIn.className = "cm-hud-btn cm-hud-icon";
  btnZoomIn.textContent = "+";
  btnZoomIn.setAttribute("aria-label", "Zoom in mind map");

  const btnFit = document.createElement("button");
  btnFit.type = "button";
  btnFit.className = "cm-hud-btn";
  btnFit.textContent = "Fit";

  if (interactive) {
    hudControls.append(btnExpandAll, btnCollapseAll, btnZoomOut, btnZoomIn, btnFit);
  }

  const hintBar = document.createElement("div");
  hintBar.className = "cm-hud-hint";
  hintBar.textContent = "Drag canvas to pan · Tap any node to expand or collapse";

  stage.append(viewport, hudTopLeft);
  if (interactive) {
    stage.append(hudControls, hintBar);
  }
  host.append(stage);

  let panX = 0;
  let panY = 0;
  let scale = 1;
  let disposed = false;

  const nodeEls = new Map<string, HTMLElement>();
  let latestBounds = { minX: -320, maxX: 320, minY: -180, maxY: 180 };

  function applyTransform(animate = false) {
    world.classList.toggle("is-animating", animate);
    world.style.transform = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${scale.toFixed(4)})`;
    // Keep subtle parallax on dotted background
    stage.style.backgroundPosition = `${(panX * 0.45).toFixed(1)}px ${(panY * 0.45).toFixed(1)}px`;
  }

  function computeLayout(): { positioned: PositionedNode[]; edges: TreeEdge[] } {
    const positioned: PositionedNode[] = [];
    const edges: TreeEdge[] = [];
    const byId = new Map<string, PositionedNode>();

    const rootBox = measureNodeBox(COURSE_OUTLINE_TREE, true);
    const rootPos: PositionedNode = {
      data: COURSE_OUTLINE_TREE,
      parentId: null,
      side: "center",
      x: 0,
      y: 0,
      w: rootBox.w,
      h: rootBox.h,
      expanded: true,
      hasExpandableContent: true,
    };
    positioned.push(rootPos);
    byId.set(rootPos.data.id, rootPos);

    const H_GAP_1 = 92;
    const H_GAP_2 = 86;
    const H_GAP_3 = 76;
    const V_GAP = 16;

    function subtreeHeight(node: CourseMindMapNode): number {
      const isExp = expandedIds.has(node.id);
      const box = measureNodeBox(node, isExp);
      if (!isExp || !node.children || node.children.length === 0) {
        return box.h;
      }
      let sum = 0;
      for (let i = 0; i < node.children.length; i++) {
        const ch = node.children[i];
        if (!ch) continue;
        sum += subtreeHeight(ch);
        if (i > 0) sum += V_GAP;
      }
      return Math.max(box.h, sum);
    }

    function layoutBranch(
      node: CourseMindMapNode,
      parentPos: PositionedNode,
      side: "left" | "right",
      centerY: number,
      edgeOffsetX: number,
    ) {
      const isExp = expandedIds.has(node.id);
      const box = measureNodeBox(node, isExp);
      const dir = side === "right" ? 1 : -1;
      const cx = edgeOffsetX + dir * (box.w / 2);
      const hasExpandable = Boolean(
        (node.children && node.children.length > 0) ||
          (node.details && node.details.length > 0) ||
          (node.labs && node.labs.length > 0),
      );

      const pos: PositionedNode = {
        data: node,
        parentId: parentPos.data.id,
        side,
        x: cx,
        y: centerY,
        w: box.w,
        h: box.h,
        expanded: isExp,
        hasExpandableContent: hasExpandable,
      };
      positioned.push(pos);
      byId.set(node.id, pos);
      edges.push({
        from: parentPos,
        to: pos,
        accent: node.level === 1 || isExp,
      });

      if (!isExp || !node.children || node.children.length === 0) return;

      const childHeights = node.children.map(subtreeHeight);
      const totalChildH =
        childHeights.reduce((acc, h) => acc + h, 0) + V_GAP * Math.max(0, childHeights.length - 1);
      let cursorY = centerY - totalChildH / 2;
      const gap = node.level === 1 ? H_GAP_2 : H_GAP_3;
      const nextEdgeX = cx + dir * (box.w / 2 + gap);

      for (let i = 0; i < node.children.length; i++) {
        const ch = node.children[i];
        const h = childHeights[i];
        if (!ch || h === undefined) continue;
        layoutBranch(ch, pos, side, cursorY + h / 2, nextEdgeX);
        cursorY += h + V_GAP;
      }
    }

    const parts = COURSE_OUTLINE_TREE.children ?? [];
    const leftParts = parts.filter(p => p.side === "left");
    const rightParts = parts.filter(p => p.side !== "left");

    const layoutSide = (sideParts: CourseMindMapNode[], side: "left" | "right") => {
      if (sideParts.length === 0) return;
      const PART_GAP = 34;
      const heights = sideParts.map(subtreeHeight);
      const totalH = heights.reduce((a, b) => a + b, 0) + PART_GAP * Math.max(0, heights.length - 1);
      let cursorY = -totalH / 2;
      const dir = side === "right" ? 1 : -1;
      const startEdgeX = dir * (rootPos.w / 2 + H_GAP_1);

      for (let i = 0; i < sideParts.length; i++) {
        const part = sideParts[i];
        const h = heights[i];
        if (!part || h === undefined) continue;
        layoutBranch(part, rootPos, side, cursorY + h / 2, startEdgeX);
        cursorY += h + PART_GAP;
      }
    };

    layoutSide(leftParts, "left");
    layoutSide(rightParts, "right");

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of positioned) {
      minX = Math.min(minX, p.x - p.w / 2);
      maxX = Math.max(maxX, p.x + p.w / 2);
      minY = Math.min(minY, p.y - p.h / 2);
      maxY = Math.max(maxY, p.y + p.h / 2);
    }
    latestBounds = { minX, maxX, minY, maxY };

    return { positioned, edges };
  }

  function renderTree(shouldFit = false) {
    if (disposed) return;
    const { positioned, edges } = computeLayout();
    const visibleIds = new Set(positioned.map(p => p.data.id));

    for (const [id, el] of nodeEls) {
      if (!visibleIds.has(id)) {
        el.remove();
        nodeEls.delete(id);
      }
    }

    // Update SVG viewBox to encompass all edges safely
    const PAD = 320;
    const vx = Math.floor(latestBounds.minX - PAD);
    const vy = Math.floor(latestBounds.minY - PAD);
    const vw = Math.ceil(latestBounds.maxX - latestBounds.minX + PAD * 2);
    const vh = Math.ceil(latestBounds.maxY - latestBounds.minY + PAD * 2);
    svg.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);
    svg.style.left = `${vx}px`;
    svg.style.top = `${vy}px`;
    svg.style.width = `${vw}px`;
    svg.style.height = `${vh}px`;

    const pathsHtml: string[] = [];
    for (const edge of edges) {
      const dir = edge.to.side === "left" ? -1 : 1;
      const sx = edge.from.x + dir * (edge.from.w / 2);
      const sy = edge.from.y;
      const ex = edge.to.x - dir * (edge.to.w / 2);
      const ey = edge.to.y;
      const dx = Math.abs(ex - sx) * 0.52;
      const c1x = sx + dir * dx;
      const c2x = ex - dir * dx;
      const cls = edge.to.data.level === 1 ? "cm-edge is-primary" : edge.accent ? "cm-edge is-active" : "cm-edge";
      pathsHtml.push(
        `<path class="${cls}" d="M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${sy.toFixed(1)}, ${c2x.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}" />`,
      );
      // Small terminal dot where branch connects to node
      pathsHtml.push(
        `<circle class="cm-edge-dot${edge.accent ? " is-active" : ""}" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="2.8" />`,
      );
    }
    svg.innerHTML = pathsHtml.join("");

    for (const item of positioned) {
      const { data } = item;
      let el = nodeEls.get(data.id);
      if (!el) {
        el = document.createElement("div");
        el.className = `cm-node cm-level-${data.level}`;
        if (interactive) {
          el.setAttribute("role", "button");
          el.tabIndex = 0;
        }

        const head = document.createElement("div");
        head.className = "cm-node-head";

        const badgeRow = document.createElement("div");
        badgeRow.className = "cm-node-top";
        if (data.badge) {
          const badge = document.createElement("span");
          badge.className = "cm-node-badge";
          badge.textContent = data.badge;
          badgeRow.append(badge);
        }

        if (interactive && item.hasExpandableContent && data.level > 0) {
          const toggleInd = document.createElement("span");
          toggleInd.className = "cm-node-toggle";
          badgeRow.append(toggleInd);
        }

        const title = document.createElement("span");
        title.className = "cm-node-title";
        title.textContent = data.title;
        head.append(badgeRow, title);

        if (data.subtitle) {
          const sub = document.createElement("span");
          sub.className = "cm-node-sub";
          sub.textContent = data.subtitle;
          head.append(sub);
        }

        el.append(head);

        if ((data.details && data.details.length > 0) || (data.labs && data.labs.length > 0)) {
          const extra = document.createElement("div");
          extra.className = "cm-node-extra";
          if (data.details && data.details.length > 0) {
            const ul = document.createElement("ul");
            ul.className = "cm-node-details";
            for (const line of data.details) {
              const li = document.createElement("li");
              li.textContent = line;
              ul.append(li);
            }
            extra.append(ul);
          }
          if (data.labs && data.labs.length > 0) {
            const labsWrap = document.createElement("div");
            labsWrap.className = "cm-node-labs";
            for (const lab of data.labs) {
              const a = document.createElement("a");
              a.className = "cm-lab-chip";
              a.href = `#/labs/${lab.slug}`;
              a.textContent = `${lab.label} →`;
              a.addEventListener("pointerdown", e => e.stopPropagation());
              a.addEventListener("click", e => e.stopPropagation());
              labsWrap.append(a);
            }
            extra.append(labsWrap);
          }
          el.append(extra);
        }

        if (interactive) {
          const handleActivate = (e: Event) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest("a")) return;
            if (!item.hasExpandableContent || data.level === 0) return;
            e.stopPropagation();
            if (expandedIds.has(data.id)) {
              expandedIds.delete(data.id);
            } else {
              expandedIds.add(data.id);
            }
            renderTree(false);
          };

          el.addEventListener("click", e => {
            if (wasDragged) return;
            handleActivate(e);
          });
          el.addEventListener("keydown", e => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleActivate(e);
            }
          });
        }

        nodesLayer.append(el);
        nodeEls.set(data.id, el);
      }

      el.classList.toggle("is-expanded", item.expanded);
      if (interactive) {
        el.setAttribute("aria-expanded", item.hasExpandableContent ? String(item.expanded) : "false");
      }
      const toggleEl = el.querySelector<HTMLElement>(".cm-node-toggle");
      if (toggleEl) {
        const count = data.children?.length ?? data.details?.length ?? 0;
        toggleEl.textContent = item.expanded ? "−" : count > 0 ? `+${count}` : "+";
      }

      el.style.width = `${item.w}px`;
      el.style.minHeight = `${item.h}px`;
      el.style.left = `${(item.x - item.w / 2).toFixed(1)}px`;
      el.style.top = `${(item.y - item.h / 2).toFixed(1)}px`;
    }

    const expandedChapters = ["ch-1", "ch-2", "ch-3", "ch-4", "ch-5", "ch-6", "ch-7"].filter(id =>
      expandedIds.has(id),
    ).length;
    options.onStatusChange?.(`${expandedChapters}/7 chapters expanded`);

    if (shouldFit) {
      fitView(false);
    }
  }

  function fitView(animate = true) {
    const rect = viewport.getBoundingClientRect();
    const vw = rect.width || 900;
    const vh = rect.height || 500;
    const contentW = Math.max(260, latestBounds.maxX - latestBounds.minX + 96);
    const contentH = Math.max(220, latestBounds.maxY - latestBounds.minY + 96);
    const nextScale = Math.min(1.04, Math.max(0.42, Math.min(vw / contentW, vh / contentH)));
    const centerX = (latestBounds.minX + latestBounds.maxX) / 2;
    const centerY = (latestBounds.minY + latestBounds.maxY) / 2;
    scale = nextScale;
    panX = vw / 2 - centerX * scale;
    panY = vh / 2 - centerY * scale;
    applyTransform(animate);
  }

  function zoomBy(factor: number) {
    const rect = viewport.getBoundingClientRect();
    const cx = (rect.width || 900) / 2;
    const cy = (rect.height || 500) / 2;
    const nextScale = Math.min(1.75, Math.max(0.36, scale * factor));
    const ratio = nextScale / scale;
    panX = cx - (cx - panX) * ratio;
    panY = cy - (cy - panY) * ratio;
    scale = nextScale;
    applyTransform(true);
  }

  btnExpandAll.addEventListener("click", () => {
    collectExpandableIds(COURSE_OUTLINE_TREE, expandedIds);
    renderTree(false);
    requestAnimationFrame(() => fitView(true));
  });

  btnCollapseAll.addEventListener("click", () => {
    expandedIds.clear();
    expandedIds.add("root");
    renderTree(false);
    requestAnimationFrame(() => fitView(true));
  });

  btnZoomIn.addEventListener("click", () => zoomBy(1.18));
  btnZoomOut.addEventListener("click", () => zoomBy(0.84));
  btnFit.addEventListener("click", () => fitView(true));

  // Pointer drag panning with clean tap threshold so touch/click expand never fights pan
  let dragging = false;
  let wasDragged = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;

  const onPointerDown = (e: PointerEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest(".cm-hud-controls") || target?.closest("a")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    dragging = true;
    wasDragged = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    panStartX = panX;
    panStartY = panY;
    viewport.classList.add("is-dragging");
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (!wasDragged && Math.hypot(dx, dy) > 6) {
      wasDragged = true;
    }
    if (wasDragged) {
      panX = panStartX + dx;
      panY = panStartY + dy;
      applyTransform(false);
    }
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    viewport.classList.remove("is-dragging");
    if (wasDragged) {
      window.setTimeout(() => {
        wasDragged = false;
      }, 40);
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (!options.fullPage && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.09 : 0.91;
    const nextScale = Math.min(1.85, Math.max(0.35, scale * factor));
    const ratio = nextScale / scale;
    panX = mx - (mx - panX) * ratio;
    panY = my - (my - panY) * ratio;
    scale = nextScale;
    applyTransform(false);
  };

  if (interactive) {
    viewport.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    viewport.addEventListener("wheel", onWheel, { passive: false });
  }

  let initialFitted = false;
  const ro = new ResizeObserver(() => {
    if (disposed) return;
    const r = viewport.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      if (!initialFitted || !interactive) {
        initialFitted = true;
        fitView(false);
      }
    }
  });
  ro.observe(viewport);

  renderTree(false);
  requestAnimationFrame(() => {
    if (!disposed) fitView(false);
  });

  return {
    expandAll: () => {
      if (interactive) btnExpandAll.click();
    },
    collapseAll: () => {
      if (interactive) btnCollapseAll.click();
    },
    fitView: () => fitView(true),
    dispose: () => {
      disposed = true;
      ro.disconnect();
      if (interactive) {
        viewport.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        viewport.removeEventListener("wheel", onWheel);
      }
      stage.remove();
    },
  };
}
