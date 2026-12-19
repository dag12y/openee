import "./style.css";
import { experiments, type Experiment } from "./catalog";
import { LAB_CATEGORIES, LAB_NAV_ORDER, MODULE_BADGES, getAdjacentLabs, type LabCategory } from "./catalog-meta";
import { mountHeroHalftoneTorus } from "./landing-halftone";
import { element } from "./ui";
import type { ParamsDrawerController } from "./params-drawer";
import { mountCourseMindMap } from "./course-map";

const THEME_KEY = "openee-theme-arch";

function getSavedTheme(): "light" | "dark" | null {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function applyTheme(theme: "light" | "dark", persist = false) {
  document.documentElement.dataset.theme = theme;
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }
}

const initialTheme = getSavedTheme() ?? "light";
applyTheme(initialTheme, false);

const app = document.querySelector<HTMLDivElement>("#app")!;
const skip = element("a", "Skip to content", "skip");
skip.href = "#content";
skip.addEventListener("click", event => {
  event.preventDefault();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
});

const navDock = element("div", undefined, "nav-dock");
const navRevealTag = document.createElement("button");
navRevealTag.type = "button";
navRevealTag.className = "nav-reveal-tag";
navRevealTag.setAttribute("aria-label", "Show navigation bar");
navRevealTag.innerHTML = `<span class="nav-reveal-grip" aria-hidden="true"></span><span class="nav-reveal-label">Menu</span><svg class="nav-reveal-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

const header = element("header", undefined, "topbar");
const headerLeft = element("div", undefined, "topbar-left");

const hamburgerWrap = element("div", undefined, "hamburger-menu-wrap app-discover-dock");
hamburgerWrap.hidden = true;
const hamburgerBtn = document.createElement("button");
hamburgerBtn.type = "button";
hamburgerBtn.className = "hamburger-btn";
hamburgerBtn.setAttribute("aria-label", "Discover modules menu");
hamburgerBtn.setAttribute("aria-haspopup", "true");
hamburgerBtn.setAttribute("aria-expanded", "false");
hamburgerBtn.innerHTML = `<span class="hamburger-lines" aria-hidden="true"><span></span><span></span><span></span></span><span class="hamburger-label">Discover</span>`;

const brand = element("a", undefined, "brand");
brand.href = "#/";
brand.setAttribute("aria-label", "OpenEE Lab home");
const mark = element("span", undefined, "mark");
mark.setAttribute("aria-hidden", "true");
mark.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="12" x2="22" y2="12" stroke-width="1.2" stroke-opacity="0.24" stroke-dasharray="1.5 2"/><path d="M2 12 C3.8 12 5 4.5 7 4.5 C9 4.5 10 19.5 12 19.5 C14 19.5 15 7.2 16.8 7.2 C18.6 7.2 19.8 12 22 12"/><circle cx="7" cy="4.5" r="1.75" fill="#6d28d9" stroke="none"/></svg>`;
brand.append(mark, element("span", "OpenEE Lab", "sr-only"));
headerLeft.append(brand);

const nav = element("nav");
nav.setAttribute("aria-label", "Primary");
const catalogLink = element("a", "Overview");
catalogLink.setAttribute("aria-label", "Overview and guided simulations");
catalogLink.href = "#/";

const signalsNavLink = element("a", "Signals");
signalsNavLink.href = "#/?cat=transforms";

const modNavLink = element("a", "Modulation");
modNavLink.href = "#/?cat=analog";

const mountedCount = experiments.filter(item => item.loadMount).length;
const benchNavLink = element("a", `All ${mountedCount} Labs`);
benchNavLink.href = "#/?section=labs";

nav.append(catalogLink, signalsNavLink, modNavLink, benchNavLink);

const themeBtn = element("button", "", "theme-toggle");
themeBtn.type = "button";
const SUN_ICON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
const MOON_ICON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
function syncThemeButton(theme: "light" | "dark") {
  themeBtn.innerHTML = theme === "dark" ? SUN_ICON_SVG : MOON_ICON_SVG;
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  themeBtn.setAttribute("aria-label", label);
  themeBtn.title = label;
}
syncThemeButton(initialTheme);
themeBtn.addEventListener("click", () => {
  const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  applyTheme(next, true);
  syncThemeButton(next);
  window.dispatchEvent(new Event("openee-theme-change"));
});

const sandboxLink = element("a", "Circuit Sandbox", "topbar-cta");
sandboxLink.href = "#/labs/circuit-sandbox";

const headerActions = element("div", undefined, "topbar-actions");
headerActions.append(themeBtn, sandboxLink);
header.append(headerLeft, nav, headerActions);
navDock.append(navRevealTag, header);

let navHideTimer: number | undefined;
function setNavRevealed(revealed: boolean) {
  if (navHideTimer !== undefined) {
    window.clearTimeout(navHideTimer);
    navHideTimer = undefined;
  }
  navDock.classList.toggle("is-revealed", revealed);
}
navRevealTag.addEventListener("mouseenter", () => {
  if (navDock.classList.contains("is-in-app")) setNavRevealed(true);
});
navRevealTag.addEventListener("click", () => {
  if (navDock.classList.contains("is-in-app")) {
    setNavRevealed(!navDock.classList.contains("is-revealed"));
  }
});
navDock.addEventListener("mouseenter", () => {
  if (navDock.classList.contains("is-in-app") && navDock.classList.contains("is-revealed")) {
    setNavRevealed(true);
  }
});
navDock.addEventListener("mouseleave", () => {
  if (!navDock.classList.contains("is-in-app")) return;
  if (navDock.contains(document.activeElement)) return;
  navHideTimer = window.setTimeout(() => setNavRevealed(false), 160);
});
navDock.addEventListener("focusin", () => {
  if (navDock.classList.contains("is-in-app")) {
    setNavRevealed(true);
  } else {
    navDock.classList.remove("is-scroll-hidden");
  }
});
navDock.addEventListener("focusout", event => {
  if (!navDock.classList.contains("is-in-app")) return;
  const nextTarget = event.relatedTarget as Node | null;
  if (!nextTarget || !navDock.contains(nextTarget)) {
    setNavRevealed(false);
  }
});
header.addEventListener("click", event => {
  const target = event.target as HTMLElement | null;
  if (target?.closest("a") && navDock.classList.contains("is-in-app")) {
    setNavRevealed(false);
  }
});

let lastLandingScrollY = Math.max(0, window.scrollY);
window.addEventListener(
  "scroll",
  () => {
    if (navDock.classList.contains("is-in-app")) return;
    const currentY = Math.max(0, window.scrollY);
    if (currentY <= 36) {
      navDock.classList.remove("is-scroll-hidden");
    } else if (currentY > lastLandingScrollY + 6 && currentY > 72 && !navDock.contains(document.activeElement)) {
      navDock.classList.add("is-scroll-hidden");
    } else if (currentY < lastLandingScrollY - 4) {
      navDock.classList.remove("is-scroll-hidden");
    }
    lastLandingScrollY = currentY;
  },
  { passive: true },
);

// Hover & Click Hamburger Discovery Menu
const menuPopover = element("div", undefined, "hamburger-popover");
menuPopover.setAttribute("role", "menu");
menuPopover.setAttribute("aria-label", "Discover laboratories");
menuPopover.hidden = true;

const menuHead = element("div", undefined, "hamburger-popover-head");
const menuHeading = element("span", `Discover Laboratories · ${mountedCount} Modules`, "hamburger-popover-title");
const menuOverviewLink = element("a", `All ${mountedCount} labs →`, "hamburger-overview-link");
menuOverviewLink.href = "#/";
menuOverviewLink.setAttribute("role", "menuitem");
menuHead.append(menuHeading, menuOverviewLink);

const menuFilterWrap = element("div", undefined, "hamburger-filter-wrap");
const menuFilter = document.createElement("input");
menuFilter.type = "search";
menuFilter.className = "hamburger-filter-input";
menuFilter.placeholder = "Filter modules (Euler, AM, Superhet, AWGN, FM, SPICE)...";
menuFilter.setAttribute("aria-label", "Filter laboratory links");
menuFilterWrap.append(menuFilter);

const menuGroupsGrid = element("div", undefined, "hamburger-groups-grid");

const MENU_GROUPS: readonly {
  label: string;
  slugs: readonly string[];
}[] = [
  {
    label: "Ch 1 · Signals & Transforms",
    slugs: ["signals", "fourier-series", "fourier-transform", "lti", "laplace-z"],
  },
  {
    label: "Ch 1 · Probability & Noise",
    slugs: ["probability", "random-processes", "spectral-noise"],
  },
  {
    label: "Ch 2 · Analog & Angle Mod",
    slugs: ["conventional-am", "dsb-sc", "ssb", "vsb", "am-comparison", "fm-pm", "commworld"],
  },
  {
    label: "Ch 2 · Digital & Pulse",
    slugs: ["digital-modulation", "pulse-modulation", "signal-channel-tools"],
  },
  {
    label: "Ch 4 · Noise Performance",
    slugs: ["awgn-channel-fidelity", "superhet-snr-chain", "analog-noise-fom"],
  },
  {
    label: "Ch 5 · Digital Transmission",
    slugs: [
      "ch5-sampling-pulse",
      "ch5-quantization-pcm",
      "ch5-line-coding",
      "ch5-passband-constellations",
    ],
  },
  {
    label: "Laboratory Hardware",
    slugs: ["circuit-sandbox"],
  },
];

const expBySlug = new Map(experiments.map(item => [item.slug, item]));
const navMetaBySlug = new Map(LAB_NAV_ORDER.map(item => [item.slug, item]));
const menuLinkBySlug = new Map<string, HTMLAnchorElement>();
const menuGroupEls: {
  groupEl: HTMLElement;
  links: { el: HTMLAnchorElement; text: string }[];
}[] = [];

for (const group of MENU_GROUPS) {
  const groupEl = element("section", undefined, "hamburger-group");
  const groupTitle = element("h3", group.label, "hamburger-group-title");
  const listEl = element("div", undefined, "hamburger-group-list");
  const links: { el: HTMLAnchorElement; text: string }[] = [];

  for (const slug of group.slugs) {
    const exp = expBySlug.get(slug);
    const meta = navMetaBySlug.get(slug);
    if (!exp) continue;
    const link = document.createElement("a");
    link.href = `#/labs/${slug}`;
    link.className = "hamburger-link";
    link.setAttribute("role", "menuitem");
    const titleSpan = element("span", exp.title, "hamburger-link-title");
    const sym = MODULE_BADGES[slug];
    const badgeEl = element("span", sym ?? "", "hamburger-link-badge");
    link.append(titleSpan, badgeEl);
    link.addEventListener("click", () => setMenuOpen(false, true));
    listEl.append(link);
    menuLinkBySlug.set(slug, link);
    links.push({
      el: link,
      text: `${exp.title} ${exp.slug} ${exp.chapter} ${(meta?.keywords ?? []).join(" ")}`.toLowerCase(),
    });
  }

  groupEl.append(groupTitle, listEl);
  menuGroupsGrid.append(groupEl);
  menuGroupEls.push({ groupEl, links });
}

menuOverviewLink.addEventListener("click", () => setMenuOpen(false, true));

menuFilter.addEventListener("input", () => {
  const q = menuFilter.value.trim().toLowerCase();
  for (const grp of menuGroupEls) {
    let anyVisible = false;
    for (const item of grp.links) {
      const match = !q || item.text.includes(q);
      item.el.hidden = !match;
      if (match) anyVisible = true;
    }
    grp.groupEl.hidden = !anyVisible;
  }
});

const menuFooter = element("div", undefined, "hamburger-footer");
const menuMindMapLink = document.createElement("a");
menuMindMapLink.href = "#/course-map";
menuMindMapLink.className = "hamburger-footer-link";
menuMindMapLink.setAttribute("role", "menuitem");
menuMindMapLink.innerHTML = `<span class="hamburger-footer-copy"><span class="hamburger-footer-title">ECEG-3174 Course Mind Map</span><span class="hamburger-footer-sub">Interactive dotted curriculum map</span></span><span class="hamburger-footer-badge">Open →</span>`;
menuMindMapLink.addEventListener("click", () => setMenuOpen(false, true));
menuFooter.append(menuMindMapLink);

menuPopover.append(menuHead, menuFilterWrap, menuGroupsGrid, menuFooter);
hamburgerWrap.append(hamburgerBtn, menuPopover);

let menuOpen = false;
let menuPinned = false;
let closeTimer: number | undefined;

function clearCloseTimer() {
  if (closeTimer !== undefined) {
    window.clearTimeout(closeTimer);
    closeTimer = undefined;
  }
}

function setMenuOpen(open: boolean, clearPin = false) {
  clearCloseTimer();
  menuOpen = open;
  if (clearPin || !open) menuPinned = false;
  menuPopover.hidden = !open;
  hamburgerWrap.classList.toggle("is-open", open);
  hamburgerBtn.setAttribute("aria-expanded", String(open));
}

hamburgerWrap.addEventListener("mouseenter", () => {
  clearCloseTimer();
  if (!menuOpen) setMenuOpen(true);
});

hamburgerWrap.addEventListener("mouseleave", () => {
  if (menuPinned || document.activeElement === menuFilter) return;
  clearCloseTimer();
  closeTimer = window.setTimeout(() => setMenuOpen(false), 180);
});

hamburgerBtn.addEventListener("click", event => {
  event.stopPropagation();
  if (menuOpen && menuPinned) {
    setMenuOpen(false, true);
  } else {
    menuPinned = true;
    setMenuOpen(true);
  }
});

document.addEventListener("click", event => {
  if (menuOpen && !hamburgerWrap.contains(event.target as Node)) {
    setMenuOpen(false, true);
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menuOpen) {
    setMenuOpen(false, true);
    hamburgerBtn.focus();
  }
});

const main = element("main");
main.id = "content";
main.tabIndex = -1;

function buildFooter(): HTMLElement {
  const footerEl = element("footer", undefined, "site-footer");
  const card = element("div", undefined, "footer-card");

  const topGrid = element("div", undefined, "footer-top-grid");

  // Column 1: Editorial description
  const bioCol = element("div", undefined, "footer-col-bio");
  bioCol.append(
    element(
      "p",
      "OpenEE Lab is an open-source engineering workbench for signals, spectra and live circuit simulation.",
      "footer-bio-text",
    ),
  );

  // Column 2: Explore
  const exploreCol = element("div", undefined, "footer-col-explore");
  exploreCol.append(element("h3", "Explore", "footer-col-heading"));
  const exploreList = element("div", undefined, "footer-explore-links");
  const exploreItems: readonly [string, string][] = [
    ["Overview", "#/"],
    ["Signals & Transforms", "#/?cat=transforms"],
    ["Ch 4 Noise Performance", "#/?cat=noise"],
    ["Ch 5 Digital Transmission", "#/?cat=ch5-digital"],
    [`All ${mountedCount} Labs`, "#/?section=labs"],
  ];
  for (const [label, href] of exploreItems) {
    const a = element("a", label, "footer-text-link");
    a.href = href;
    exploreList.append(a);
  }
  exploreCol.append(exploreList);

  // Column 3: Two stacked action CTAs
  const ctaCol = element("div", undefined, "footer-col-actions");
  const ARROW_UP_RIGHT = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>`;

  const primaryAction = element("a", undefined, "footer-action-item is-accent");
  primaryAction.href = "#/labs/circuit-sandbox";
  const primaryTitleRow = element("span", undefined, "footer-action-title-row");
  const primaryBadge = element("span", undefined, "footer-action-badge");
  primaryBadge.innerHTML = ARROW_UP_RIGHT;
  primaryTitleRow.append(element("span", "Circuit Sandbox", "footer-action-title"), primaryBadge);
  primaryAction.append(primaryTitleRow, element("span", "Wire schematics & virtual scopes", "footer-action-sub"));

  const secondaryAction = element("a", undefined, "footer-action-item is-dark");
  secondaryAction.href = "#/labs/conventional-am";
  const secondaryTitleRow = element("span", undefined, "footer-action-title-row");
  const secondaryBadge = element("span", undefined, "footer-action-badge");
  secondaryBadge.innerHTML = ARROW_UP_RIGHT;
  secondaryTitleRow.append(element("span", "Guided Labs", "footer-action-title"), secondaryBadge);
  secondaryAction.append(secondaryTitleRow, element("span", `${mountedCount} interactive EE modules`, "footer-action-sub"));

  ctaCol.append(primaryAction, secondaryAction);

  topGrid.append(bioCol, exploreCol, ctaCol);

  const wordmarkWrap = element("div", undefined, "footer-wordmark-wrap");
  const wordmark = element("div", "openee", "footer-wordmark");
  wordmark.setAttribute("aria-hidden", "true");
  wordmarkWrap.append(wordmark);

  card.append(topGrid, wordmarkWrap);

  const bottomBar = element("div", undefined, "footer-bottom-bar");
  const bottomLeft = element("div", undefined, "footer-bottom-meta");
  bottomLeft.append(
    element("span", "OpenEE Lab © 2026"),
    element("span", "·"),
    element("span", "Signals, Spectra & Circuits"),
  );
  const bottomRight = element("div", undefined, "footer-bottom-meta");
  bottomRight.append(element("span", `${mountedCount} Interactive Laboratories · Browser-native WASM`));
  bottomBar.append(bottomLeft, bottomRight);

  footerEl.append(card, bottomBar);
  return footerEl;
}

const GLASS_MAIN_VIEWBOX_PATH =
  "M 28 0 H 332 A 28 28 0 0 1 360 28 V 204 A 24 24 0 0 1 336 228 H 206 Q 188 232 175 245 L 122 302 Q 108 320 88 320 H 28 A 28 28 0 0 1 0 292 V 28 A 28 28 0 0 1 28 0 Z";

const GLASS_NOTCH_VIEWBOX_PATH =
  "M 86 0 H 216 A 22 22 0 0 1 238 22 V 51 A 22 22 0 0 1 216 73 H 20 Q 2 73 14 57 L 63 11 Q 73 0 86 0 Z";

const GLASS_MAIN_BORDER_MASK_URI = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 320' preserveAspectRatio='none'><defs><clipPath id='c'><path d='${GLASS_MAIN_VIEWBOX_PATH}'/></clipPath></defs><path d='${GLASS_MAIN_VIEWBOX_PATH}' fill='none' stroke='black' stroke-width='4.2' clip-path='url(#c)'/></svg>`,
)}")`;

const GLASS_NOTCH_BORDER_MASK_URI = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 238 73' preserveAspectRatio='none'><defs><clipPath id='c'><path d='${GLASS_NOTCH_VIEWBOX_PATH}'/></clipPath></defs><path d='${GLASS_NOTCH_VIEWBOX_PATH}' fill='none' stroke='black' stroke-width='4.2' clip-path='url(#c)'/></svg>`,
)}")`;

const glassSvgDefs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
glassSvgDefs.setAttribute("aria-hidden", "true");
glassSvgDefs.setAttribute("width", "0");
glassSvgDefs.setAttribute("height", "0");
glassSvgDefs.classList.add("glass-svg-defs");
glassSvgDefs.innerHTML = `
  <defs>
    <clipPath id="openee-body-clip-px">
      <path d="${GLASS_MAIN_VIEWBOX_PATH}" />
    </clipPath>
    <clipPath id="openee-notch-clip-px">
      <path d="${GLASS_NOTCH_VIEWBOX_PATH}" />
    </clipPath>

    <radialGradient id="openee-glass-card-fill" cx="22%" cy="16%" r="115%">
      <stop offset="0%" class="glass-stop-fill-0" />
      <stop offset="56%" class="glass-stop-fill-1" />
      <stop offset="100%" class="glass-stop-fill-2" />
    </radialGradient>

    <linearGradient id="openee-glass-sheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" class="glass-stop-sheen-0" />
      <stop offset="48%" class="glass-stop-sheen-1" />
      <stop offset="100%" class="glass-stop-sheen-2" />
    </linearGradient>

    <radialGradient id="openee-glass-wave-a" cx="24%" cy="18%" r="65%">
      <stop offset="0%" class="glass-stop-wave-a-0" />
      <stop offset="55%" class="glass-stop-wave-a-1" />
      <stop offset="100%" class="glass-stop-wave-clear" />
    </radialGradient>

    <linearGradient id="openee-glass-bevel-wide" x1="0.08" y1="0" x2="0.92" y2="1">
      <stop offset="0%" class="glass-stop-bevel-0" />
      <stop offset="32%" class="glass-stop-bevel-1" />
      <stop offset="68%" class="glass-stop-bevel-2" />
      <stop offset="100%" class="glass-stop-bevel-3" />
    </linearGradient>

    <linearGradient id="openee-glass-rim-grad" x1="0.06" y1="0" x2="0.94" y2="1">
      <stop offset="0%" class="glass-stop-rim-0" />
      <stop offset="28%" class="glass-stop-rim-1" />
      <stop offset="66%" class="glass-stop-rim-2" />
      <stop offset="100%" class="glass-stop-rim-3" />
    </linearGradient>

    <linearGradient id="openee-glass-notch-rim-grad" x1="0.06" y1="0" x2="0.94" y2="1">
      <stop offset="0%" class="glass-stop-rim-0" />
      <stop offset="50%" class="glass-stop-rim-2" />
      <stop offset="100%" class="glass-stop-rim-3" />
    </linearGradient>
  </defs>
`;
const footer = buildFooter();
app.append(glassSvgDefs, skip, navDock, hamburgerWrap, main, footer);

function getCurrentPath(): string {
  const raw = location.hash.slice(1) || "/";
  const qIdx = raw.indexOf("?");
  return qIdx >= 0 ? raw.slice(0, qIdx) : raw;
}

function getHashParams(): URLSearchParams {
  const raw = location.hash.slice(1) || "/";
  const qIdx = raw.indexOf("?");
  return qIdx >= 0 ? new URLSearchParams(raw.slice(qIdx + 1)) : new URLSearchParams();
}

function splitCardTitle(title: string): { top: string; accent: string; singleWord: boolean } {
  const parenIdx = title.indexOf(" (");
  if (parenIdx > 0) {
    return {
      top: title.slice(0, parenIdx).trim(),
      accent: title.slice(parenIdx + 1).trim(),
      singleWord: false,
    };
  }
  const ampIdx = title.indexOf(" & ");
  if (ampIdx > 0) {
    return {
      top: title.slice(0, ampIdx).trim(),
      accent: `& ${title.slice(ampIdx + 3).trim()}`,
      singleWord: false,
    };
  }
  const words = title.trim().split(/\s+/);
  if (words.length <= 1) {
    return { top: "", accent: title, singleWord: true };
  }
  const splitAt = words.length === 2 ? 1 : Math.ceil(words.length / 2);
  return {
    top: words.slice(0, splitAt).join(" "),
    accent: words.slice(splitAt).join(" "),
    singleWord: false,
  };
}

function applyMaskUri(el: HTMLElement, uri: string) {
  el.style.maskImage = uri;
  el.style.webkitMaskImage = uri;
}

function createExperimentCard(item: Experiment, indexNum: number): HTMLElement {
  const card = element("article", undefined, "experiment bench-card glass-bench-card");
  card.addEventListener("pointerenter", () => {
    void item.loadMount?.();
  }, { once: true });
  card.addEventListener("click", event => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a")) return;
    window.location.hash = `#/labs/${item.slug}`;
  });

  const stage = element("div", undefined, "glass-card-stage");

  const bodySvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  bodySvg.setAttribute("viewBox", "0 0 360 320");
  bodySvg.setAttribute("preserveAspectRatio", "none");
  bodySvg.setAttribute("aria-hidden", "true");
  bodySvg.classList.add("glass-card-svg");
  bodySvg.innerHTML = `
    <g clip-path="url(#openee-body-clip-px)">
      <path d="${GLASS_MAIN_VIEWBOX_PATH}" fill="url(#openee-glass-card-fill)" />
      <path d="${GLASS_MAIN_VIEWBOX_PATH}" fill="url(#openee-glass-wave-a)" />
      <path d="${GLASS_MAIN_VIEWBOX_PATH}" class="glass-hover-wash" />
      <polygon points="-20,110 215,-30 285,22 25,185" fill="url(#openee-glass-sheen)" opacity="0.42" />
      <path d="${GLASS_MAIN_VIEWBOX_PATH}" fill="none" stroke="url(#openee-glass-bevel-wide)" stroke-width="10" />
      <path d="${GLASS_MAIN_VIEWBOX_PATH}" fill="none" class="glass-inner-rim" stroke-width="2" />
    </g>
    <path d="${GLASS_MAIN_VIEWBOX_PATH}" fill="none" stroke="url(#openee-glass-rim-grad)" stroke-width="0.9" opacity="0.38" vector-effect="non-scaling-stroke" />
  `;

  const bodyBorder = element("div", undefined, "glass-rotating-border");
  bodyBorder.setAttribute("aria-hidden", "true");
  applyMaskUri(bodyBorder, GLASS_MAIN_BORDER_MASK_URI);

  const content = element("div", undefined, "glass-card-content");
  const topRow = element("div", undefined, "glass-card-top");

  const titleWrap = element("div", undefined, "glass-card-title-wrap");
  const split = splitCardTitle(item.title);
  if (split.singleWord) {
    const pre = element(
      "span",
      (item.chapter.split("·")[0] ?? item.chapter).trim(),
      "glass-title-top glass-title-pre",
    );
    pre.setAttribute("aria-hidden", "true");
    titleWrap.append(pre);
  }
  const h2 = document.createElement("h2");
  h2.className = "glass-card-title";
  if (split.singleWord) {
    h2.append(element("span", split.accent, "glass-title-accent"));
  } else {
    h2.append(
      element("span", split.top, "glass-title-top"),
      document.createTextNode(" "),
      element("span", split.accent, "glass-title-accent"),
    );
  }
  titleWrap.append(h2);

  const numStr = String(indexNum + 1).padStart(2, "0");
  const chapterHead = item.chapter.replace("Chapter ", "Ch ").split("·")[0] ?? item.chapter;
  const shortChapter = chapterHead.trim();
  const badge = element("div", undefined, "glass-card-badge");
  badge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg><span>${numStr} · ${shortChapter}</span>`;

  topRow.append(titleWrap, badge);

  content.append(topRow);

  const notchLink = document.createElement("a");
  notchLink.href = `#/labs/${item.slug}`;
  notchLink.className = "launch glass-notch-cta";
  notchLink.setAttribute("aria-label", `Open ${item.title}`);

  const notchSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  notchSvg.setAttribute("viewBox", "0 0 238 73");
  notchSvg.setAttribute("preserveAspectRatio", "none");
  notchSvg.setAttribute("aria-hidden", "true");
  notchSvg.classList.add("glass-notch-svg");
  notchSvg.innerHTML = `
    <g clip-path="url(#openee-notch-clip-px)">
      <path d="${GLASS_NOTCH_VIEWBOX_PATH}" fill="url(#openee-glass-card-fill)" />
      <path d="${GLASS_NOTCH_VIEWBOX_PATH}" fill="url(#openee-glass-wave-a)" opacity="0.65" />
      <path d="${GLASS_NOTCH_VIEWBOX_PATH}" class="glass-hover-wash" />
      <polygon points="30,-10 145,-10 95,80 -5,80" fill="url(#openee-glass-sheen)" opacity="0.4" />
      <path d="${GLASS_NOTCH_VIEWBOX_PATH}" fill="none" stroke="url(#openee-glass-bevel-wide)" stroke-width="8" />
      <path d="${GLASS_NOTCH_VIEWBOX_PATH}" fill="none" class="glass-inner-rim" stroke-width="1.8" />
    </g>
    <path d="${GLASS_NOTCH_VIEWBOX_PATH}" fill="none" stroke="url(#openee-glass-notch-rim-grad)" stroke-width="0.9" opacity="0.38" vector-effect="non-scaling-stroke" />
  `;

  const notchBorder = element("div", undefined, "glass-rotating-border glass-notch-rotating-border");
  notchBorder.setAttribute("aria-hidden", "true");
  applyMaskUri(notchBorder, GLASS_NOTCH_BORDER_MASK_URI);

  const notchLabel = element("span", undefined, "glass-notch-label");
  notchLabel.append(element("span", "Open →"));

  notchLink.append(notchSvg, notchBorder, notchLabel);

  stage.append(bodySvg, bodyBorder, content, notchLink);
  card.append(stage);
  return card;
}

const CORE_SLUGS = new Set(["conventional-am", "fourier-series", "circuit-sandbox"]);

let catalogQuery = "";
let catalogCategory: LabCategory = "all";

function matchesCatalogFilter(item: Experiment, query: string, category: LabCategory): boolean {
  if (category !== "all" && item.category !== category) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    item.title,
    item.chapter,
    item.description,
    item.slug,
    ...(item.keywords ?? []),
  ]
    .join(" ")
    .toLowerCase();
  return q.split(/\s+/).every(token => haystack.includes(token));
}

function buildModulePager(slug: string): HTMLElement | null {
  const { prev, next } = getAdjacentLabs(slug);
  if (!prev && !next) return null;

  const pager = element("nav", undefined, "module-pager");
  pager.setAttribute("aria-label", "Module sequence");

  const leftWrap = element("div", undefined, "module-pager-links");
  if (prev) {
    const prevLink = element("a", `← Previous: ${prev.title}`, "openee-nav-link");
    prevLink.href = `#/labs/${prev.slug}`;
    leftWrap.append(prevLink);
  }

  const allLink = element("a", "All labs", "openee-nav-link openee-nav-all");
  allLink.href = "#/";

  const rightWrap = element("div", undefined, "module-pager-links");
  if (next) {
    const nextLink = element("a", `Next: ${next.title} →`, "openee-nav-link");
    nextLink.href = `#/labs/${next.slug}`;
    rightWrap.append(nextLink);
  }

  pager.append(leftWrap, allLink, rightWrap);
  return pager;
}

function renderCatalogView(): () => void {
  document.title = "OpenEE Lab · Signals, Spectra & Circuit Simulation";
  const mounted = experiments.filter(item => item.loadMount);

  const params = getHashParams();
  const catParam = params.get("cat") as LabCategory | null;
  if (catParam && LAB_CATEGORIES.some(c => c.id === catParam)) {
    catalogCategory = catParam;
  } else if (!params.toString()) {
    catalogCategory = "all";
  }

  const archFrame = element("div", undefined, "arch-frame");

  // 1. Centered Architectural Hero + Procedural Halftone Torus Stage
  const hero = element("header", undefined, "arch-hero");
  const heroInner = element("div", undefined, "arch-hero-inner");
  const heroKicker = element(
    "p",
    `Signals, Spectra & Circuits · ${mounted.length} Interactive Workbenches`,
    "arch-kicker",
  );
  const h1 = document.createElement("h1");
  h1.className = "arch-hero-title";
  h1.append(
    element("span", "Precision Simulations for", "arch-title-strong"),
    document.createElement("br"),
    element("span", "Signals, Spectra & Circuits", "arch-title-muted"),
  );
  const lede = element(
    "p",
    "Synthesize live waveforms, analyze Fourier and Laplace planes, compare analog and digital modulation links, and probe ngspice circuits directly in your browser.",
    "arch-hero-lede",
  );

  // First focusable element inside <main id="content"> MUST match /Open Conventional AM/
  const heroActions = element("div", undefined, "arch-hero-actions");
  const primaryCta = element("a", "Open Conventional AM →", "hero-primary-cta");
  primaryCta.href = "#/labs/conventional-am";
  const amExp = expBySlug.get("conventional-am");
  primaryCta.addEventListener("pointerenter", () => { void amExp?.loadMount?.(); }, { once: true });
  primaryCta.addEventListener("focus", () => { void amExp?.loadMount?.(); }, { once: true });

  const secondaryCta = element("a", "Open Circuit Sandbox", "hero-secondary-link");
  secondaryCta.href = "#/labs/circuit-sandbox";
  const circuitExp = expBySlug.get("circuit-sandbox");
  secondaryCta.addEventListener("pointerenter", () => { void circuitExp?.loadMount?.(); }, { once: true });
  secondaryCta.addEventListener("focus", () => { void circuitExp?.loadMount?.(); }, { once: true });

  const commWorldCta = element("a", "Explore CommWorld 3D", "hero-secondary-link");
  commWorldCta.href = "#/labs/commworld";
  const commWorldExp = expBySlug.get("commworld");
  commWorldCta.addEventListener("pointerenter", () => { void commWorldExp?.loadMount?.(); }, { once: true });
  commWorldCta.addEventListener("focus", () => { void commWorldExp?.loadMount?.(); }, { once: true });

  heroActions.append(primaryCta, secondaryCta, commWorldCta);
  heroInner.append(heroKicker, h1, lede, heroActions);

  const heroHalftone = mountHeroHalftoneTorus();
  hero.append(heroInner, heroHalftone.node);

  // Subtle architectural hatched divider strip
  const hatchDivider = element("div", undefined, "arch-hatch-divider");
  hatchDivider.setAttribute("aria-hidden", "true");

  // 2. White-background Curriculum Mind Map Card above "Your experiment bench"
  const courseMapCard = element("section", undefined, "course-map-card");
  courseMapCard.id = "curriculum-map";
  courseMapCard.setAttribute("aria-label", "ECEG-3174 Communication Systems Mind Map");

  const cmHeader = element("div", undefined, "course-map-card-head");
  const cmTitleWrap = element("div", undefined, "course-map-card-copy");
  cmTitleWrap.append(
    element("p", "ECEG-3174 · Communication Systems Course Outline", "eyebrow"),
    element("h2", "Course Curriculum Mind Map", "course-map-card-title"),
    element(
      "p",
      "Overview of all 4 course parts and 7 chapters. Open the full map to expand subtopics and launch linked workbenches.",
      "course-map-card-lede",
    ),
  );
  const cmActions = element("div", undefined, "course-map-card-actions");
  const cmFullLink = element("a", "Open Full Map →", "course-map-open-link");
  cmFullLink.href = "#/course-map";
  cmActions.append(cmFullLink);
  cmHeader.append(cmTitleWrap, cmActions);

  const cmHost = element("div", undefined, "course-map-host");
  const cmController = mountCourseMindMap(cmHost, { interactive: false });
  courseMapCard.append(cmHeader, cmHost);

  // 3. Experiment Bench Header, Search & Category Filter
  const benchSection = element("section", undefined, "arch-bench-section");
  benchSection.id = "laboratories";

  const benchHeader = element("div", undefined, "bench-header");
  const benchTitleWrap = element("div");
  benchTitleWrap.append(
    element("p", `All ${mounted.length} Interactive Workbenches`, "eyebrow"),
    element("h2", "Your experiment bench", "bench-title"),
  );
  const benchAllLink = element("a", "Open Circuit Sandbox →", "bench-compare-link");
  benchAllLink.href = "#/labs/circuit-sandbox";
  benchHeader.append(benchTitleWrap, benchAllLink);

  const toolbar = element("section", undefined, "catalog-toolbar");
  toolbar.setAttribute("role", "search");
  toolbar.setAttribute("aria-label", "Search and filter simulations");

  const toolbarTop = element("div", undefined, "catalog-toolbar-top");
  const searchBox = element("label", undefined, "catalog-search-box");
  const searchIcon = element("span", "/", "catalog-search-icon");
  searchIcon.setAttribute("aria-hidden", "true");
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.value = catalogQuery;
  searchInput.placeholder = `Search all ${mounted.length} labs (Euler, LTI, Superhet, AWGN, Nyquist, PCM, QAM, SPICE)...`;
  searchInput.setAttribute("aria-label", "Search guided simulations");
  const searchKbd = element("kbd", "/", "catalog-search-kbd");
  searchKbd.title = "Press / to focus search";
  searchBox.append(searchIcon, searchInput, searchKbd);

  const metaRow = element("div", undefined, "catalog-meta-row");
  const countLabel = element("span");
  const clearBtn = element("button", "Clear filters", "catalog-clear-btn");
  clearBtn.type = "button";
  metaRow.append(countLabel, clearBtn);
  toolbarTop.append(searchBox, metaRow);

  const filterRow = element("div", undefined, "catalog-filter-row");
  filterRow.setAttribute("role", "group");
  filterRow.setAttribute("aria-label", "Filter by topic category");

  const filterButtons = new Map<LabCategory, HTMLButtonElement>();
  for (const cat of LAB_CATEGORIES) {
    const count =
      cat.id === "all"
        ? mounted.length
        : mounted.filter(item => item.category === cat.id).length;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "catalog-filter-btn";
    btn.setAttribute("aria-pressed", String(catalogCategory === cat.id));
    btn.append(
      element("span", cat.label),
      element("span", String(count), "catalog-filter-count"),
    );
    btn.addEventListener("click", () => {
      catalogCategory = cat.id;
      syncCatalogResults();
    });
    filterButtons.set(cat.id, btn);
    filterRow.append(btn);
  }

  toolbar.append(toolbarTop, filterRow);

  const resultsSlot = element("div");

  function syncCatalogResults() {
    const isUnfiltered = catalogQuery.trim() === "" && catalogCategory === "all";
    for (const [catId, btn] of filterButtons) {
      btn.setAttribute("aria-pressed", String(catalogCategory === catId));
    }

    resultsSlot.replaceChildren();

    const filtered = mounted.filter(item =>
      matchesCatalogFilter(item, catalogQuery, catalogCategory),
    );

    countLabel.textContent = `Showing ${filtered.length} of ${mounted.length} laboratories`;
    clearBtn.hidden = isUnfiltered;

    if (isUnfiltered) {
      let runningIndex = 0;
      const coreItems = mounted.filter(item => CORE_SLUGS.has(item.slug));
      if (coreItems.length > 0) {
        const coreTitle = element("div", undefined, "catalog-section-title");
        coreTitle.append(
          element("h3", "Core Instruments"),
          element("span", "AM · Fourier S3 · ngspice", "eyebrow"),
        );
        const coreShelf = element("section", undefined, "experiment-shelf bench-grid-3");
        coreShelf.setAttribute("aria-label", "Core workbenches");
        for (const item of coreItems) {
          coreShelf.append(createExperimentCard(item, runningIndex++));
        }
        resultsSlot.append(coreTitle, coreShelf);
      }

      const ch1Items = mounted.filter(
        item => !CORE_SLUGS.has(item.slug) && item.chapter.startsWith("Chapter 1"),
      );
      if (ch1Items.length > 0) {
        const ch1Title = element("div", undefined, "catalog-section-title");
        ch1Title.append(
          element("h3", "Chapter 1 · Signals, Transforms, Probability & Noise"),
          element("span", `${ch1Items.length} laboratories`, "eyebrow"),
        );
        const ch1Shelf = element("section", undefined, "experiment-shelf bench-grid-3");
        ch1Shelf.setAttribute("aria-label", "Chapter 1 laboratories");
        for (const item of ch1Items) {
          ch1Shelf.append(createExperimentCard(item, runningIndex++));
        }
        resultsSlot.append(ch1Title, ch1Shelf);
      }

      const ch2Items = mounted.filter(
        item => !CORE_SLUGS.has(item.slug) && item.chapter.startsWith("Chapter 2"),
      );
      if (ch2Items.length > 0) {
        const ch2Title = element("div", undefined, "catalog-section-title");
        ch2Title.append(
          element("h3", "Chapter 2 · Analog, Angle, Digital & Pulse Communications"),
          element("span", `${ch2Items.length} laboratories`, "eyebrow"),
        );
        const ch2Shelf = element("section", undefined, "experiment-shelf bench-grid-3");
        ch2Shelf.setAttribute("aria-label", "Chapter 2 laboratories");
        for (const item of ch2Items) {
          ch2Shelf.append(createExperimentCard(item, runningIndex++));
        }
        resultsSlot.append(ch2Title, ch2Shelf);
      }

      const ch4Items = mounted.filter(
        item => !CORE_SLUGS.has(item.slug) && item.chapter.startsWith("Chapter 4"),
      );
      if (ch4Items.length > 0) {
        const ch4Title = element("div", undefined, "catalog-section-title");
        ch4Title.append(
          element("h3", "Chapter 4 · Noise Performance of Analog Modulation"),
          element("span", `${ch4Items.length} laboratories`, "eyebrow"),
        );
        const ch4Shelf = element("section", undefined, "experiment-shelf bench-grid-3");
        ch4Shelf.setAttribute("aria-label", "Chapter 4 laboratories");
        for (const item of ch4Items) {
          ch4Shelf.append(createExperimentCard(item, runningIndex++));
        }
        resultsSlot.append(ch4Title, ch4Shelf);
      }

      const ch5Items = mounted.filter(
        item => !CORE_SLUGS.has(item.slug) && item.chapter.startsWith("Chapter 5"),
      );
      if (ch5Items.length > 0) {
        const ch5Title = element("div", undefined, "catalog-section-title");
        ch5Title.append(
          element("h3", "Chapter 5 · Digital Modulation & Signal Conversion"),
          element("span", `${ch5Items.length} laboratories`, "eyebrow"),
        );
        const ch5Shelf = element("section", undefined, "experiment-shelf bench-grid-3");
        ch5Shelf.setAttribute("aria-label", "Chapter 5 laboratories");
        for (const item of ch5Items) {
          ch5Shelf.append(createExperimentCard(item, runningIndex++));
        }
        resultsSlot.append(ch5Title, ch5Shelf);
      }
    } else if (filtered.length === 0) {
      const empty = element("div", undefined, "catalog-empty");
      empty.append(
        element("h2", "No matching simulations"),
        element(
          "p",
          "Try another keyword such as Euler, Costas, Hilbert, Carson, AWGN, or s-plane, or reset the category filter.",
        ),
      );
      const resetEmptyBtn = element("button", "Clear filters", "catalog-clear-btn");
      resetEmptyBtn.type = "button";
      resetEmptyBtn.addEventListener("click", () => {
        catalogQuery = "";
        catalogCategory = "all";
        searchInput.value = "";
        syncCatalogResults();
      });
      empty.append(resetEmptyBtn);
      resultsSlot.append(empty);
    } else {
      const shelf = element("section", undefined, "experiment-shelf bench-grid-3");
      shelf.setAttribute("aria-label", "Matching simulations");
      filtered.forEach((item, idx) => {
        shelf.append(createExperimentCard(item, idx));
      });
      resultsSlot.append(shelf);
    }
  }

  searchInput.addEventListener("input", () => {
    catalogQuery = searchInput.value;
    syncCatalogResults();
  });

  searchInput.addEventListener("keydown", event => {
    if (event.key === "Escape" && catalogQuery) {
      catalogQuery = "";
      searchInput.value = "";
      syncCatalogResults();
    }
  });

  clearBtn.addEventListener("click", () => {
    catalogQuery = "";
    catalogCategory = "all";
    searchInput.value = "";
    syncCatalogResults();
  });

  syncCatalogResults();
  benchSection.append(benchHeader, toolbar, resultsSlot);

  archFrame.append(hero, hatchDivider, courseMapCard, benchSection);

  const pending = experiments.filter(item => !item.loadMount);
  if (pending.length > 0) {
    const planned = element("details", undefined, "planned");
    planned.append(element("summary", `Planned modules (${pending.length})`));
    const grid = element("ul", undefined, "catalog-grid");
    for (const item of pending) {
      const entry = element("li", undefined, "planned-card");
      entry.append(element("span", item.chapter, "eyebrow"), element("span", item.title, "planned-title"));
      grid.append(entry);
    }
    planned.append(grid);
    archFrame.append(planned);
  }

  main.append(archFrame);

  if (params.get("section") === "labs" || catParam) {
    requestAnimationFrame(() => {
      benchSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return () => {
    heroHalftone.dispose();
    cmController.dispose();
  };
}

function renderCourseMapPage(): () => void {
  document.title = "ECEG-3174 Course Mind Map | OpenEE Lab";

  const head = element("div", undefined, "lab-heading cm-page-heading");
  const copy = element("div");
  copy.append(
    element("p", "ECEG-3174 · Introduction to Communication Systems", "eyebrow"),
    element("h1", "Communication Systems Curriculum Mind Map"),
  );
  const actions = element("div", undefined, "cm-page-actions");
  const statusEl = element("span", "0/7 chapters expanded", "cm-page-status");
  const backLink = element("a", "← Back to Labs", "openee-nav-link");
  backLink.href = "#/";
  actions.append(statusEl, backLink);
  head.append(copy, actions);

  const host = element("section", undefined, "course-map-full-host");
  host.setAttribute("aria-label", "Interactive ECEG-3174 course mind map");
  const cmController = mountCourseMindMap(host, {
    fullPage: true,
    onStatusChange: summary => {
      statusEl.textContent = summary;
    },
  });

  main.append(head, host);

  return () => {
    cmController.dispose();
  };
}

addEventListener("keydown", event => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;
  const searchInput = main.querySelector<HTMLInputElement>('.catalog-search-box input[type="search"]');
  if (searchInput) {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

let cleanup: (() => void) | undefined;
let renderSeq = 0;
let paramsDrawer: ParamsDrawerController | undefined;
let paramsDrawerPromise: Promise<ParamsDrawerController> | undefined;

function syncParamsDrawer(inApp: boolean, labTitle = "", seq?: number) {
  if (!inApp) {
    paramsDrawer?.setInApp(false);
    return;
  }
  if (paramsDrawer) {
    paramsDrawer.setInApp(true, labTitle);
    return;
  }
  paramsDrawerPromise ??= import("./params-drawer").then(m => {
    paramsDrawer = m.createParamsDrawer(app, main);
    return paramsDrawer;
  });
  void paramsDrawerPromise.then(ctrl => {
    if (seq !== undefined && seq !== renderSeq) return;
    const currentPath = getCurrentPath();
    ctrl.setInApp(
      currentPath !== "/" &&
        currentPath !== "/course-map" &&
        currentPath !== "/labs/circuit-sandbox" &&
        currentPath !== "/labs/commworld",
      labTitle,
    );
  });
}

function render(focus: boolean) {
  const seq = ++renderSeq;
  cleanup?.();
  cleanup = undefined;
  main.replaceChildren();
  const path = getCurrentPath();
  const experiment = experiments.find(item => `/labs/${item.slug}` === path && item.loadMount);

  main.classList.toggle("catalog-page", path === "/");
  main.classList.toggle("course-map-page", path === "/course-map");
  document.documentElement.classList.toggle("tactile-lab", path !== "/");
  const inApp = path !== "/";
  const hasParamsDock =
    inApp &&
    path !== "/course-map" &&
    path !== "/labs/circuit-sandbox" &&
    path !== "/labs/commworld";
  navDock.classList.toggle("is-in-app", inApp);
  navDock.classList.remove("is-scroll-hidden");
  lastLandingScrollY = Math.max(0, window.scrollY);
  setNavRevealed(false);
  hamburgerWrap.hidden = !inApp;
  footer.hidden = inApp;
  syncParamsDrawer(hasParamsDock, experiment?.title ?? "", seq);
  main.classList.toggle("circuit-wide", path === "/labs/circuit-sandbox");
  main.classList.toggle("commworld-fullscreen", path === "/labs/commworld");
  main.classList.toggle(
    "workbench-wide",
    Boolean(
      experiment?.loadMount &&
        path !== "/labs/circuit-sandbox" &&
        path !== "/labs/commworld" &&
        path !== "/labs/conventional-am" &&
        path !== "/labs/fourier-series",
    ),
  );

  const hashParams = getHashParams();
  const activeCat = hashParams.get("cat");
  const activeSection = hashParams.get("section");

  catalogLink.setAttribute(
    "aria-current",
    path === "/" && !activeCat && !activeSection ? "page" : "false",
  );
  signalsNavLink.setAttribute("aria-current", path === "/" && activeCat === "transforms" ? "page" : "false");
  modNavLink.setAttribute("aria-current", path === "/" && activeCat === "analog" ? "page" : "false");
  benchNavLink.setAttribute("aria-current", path === "/" && activeSection === "labs" ? "page" : "false");
  sandboxLink.setAttribute("aria-current", path === "/labs/circuit-sandbox" ? "page" : "false");

  menuOverviewLink.setAttribute("aria-current", path === "/" ? "page" : "false");
  menuMindMapLink.setAttribute("aria-current", path === "/course-map" ? "page" : "false");
  for (const [slug, link] of menuLinkBySlug) {
    link.setAttribute("aria-current", path === `/labs/${slug}` ? "page" : "false");
  }
  setMenuOpen(false, true);

  if (experiment?.loadMount) {
    document.title = `${experiment.title} | OpenEE Lab`;
    main.append(element("div", `Loading ${experiment.title}…`, "openee-loading-lab"));
    void experiment
      .loadMount()
      .then(mountFn => {
        if (seq !== renderSeq) return;
        main.replaceChildren();
        const unmountLab = mountFn(main);
        let unmountCommands: (() => void) | undefined;
        cleanup = () => {
          unmountCommands?.();
          unmountLab();
        };
        if (experiment.slug !== "commworld") {
          void import("./ai/mount").then(({ mountCommands }) => {
            if (seq === renderSeq) unmountCommands = mountCommands(main, experiment.slug, experiment.title);
          });
        }
        if (path !== "/labs/circuit-sandbox" && path !== "/labs/commworld") {
          const pager = buildModulePager(experiment.slug);
          if (pager) main.append(pager);
        }
        paramsDrawer?.refresh();
      })
      .catch(() => {
        if (seq !== renderSeq) return;
        main.replaceChildren(
          element("h1", "Failed to load laboratory"),
          element("p", "Please refresh or select another workbench."),
        );
      });
  } else if (path === "/course-map") {
    cleanup = renderCourseMapPage();
  } else if (path === "/") {
    cleanup = renderCatalogView();
  } else {
    document.title = "Experiment unavailable | OpenEE Lab";
    main.append(
      element("h1", "Experiment unavailable"),
      element("p", "Choose an available experiment in Guided simulations."),
    );
  }
  if (focus) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

addEventListener("hashchange", () => render(true));
addEventListener("pagehide", event => {
  if (!event.persisted) cleanup?.();
});
render(false);
