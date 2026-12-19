import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

let browser, server, origin;
before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell",
  });
});

after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
});

test("Circuit Simulation delivers empty startup, 2D wire move, digital & analog comms, movable popups, Spectral Analyzer, and LaTeX formulas", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  try {
    await page.goto(origin);
    await page.getByRole("link", { name: /Open Circuit Simulation/ }).first().click();
    await page.getByRole("heading", { name: "Circuit Simulation", exact: true }).waitFor();

    // Attached <header><p> removed cleanly per focus-mode selection
    assert.equal(
      await page.locator("main#content > header p").count(),
      0,
      "Header subtitle paragraph should be removed",
    );

    // Default startup canvas should be completely empty with no idle HUD span and no topbar Details/Meters/Save/Load JSON
    assert.equal(await page.locator("g.cs-comp").count(), 0, "Default circuit should start empty");
    assert.equal(await page.locator("g.cs-wire-group").count(), 0, "Default circuit should have no wires");
    assert.equal(await page.locator(".cs-float-diag-box").count(), 0, "Empty canvas should not auto-open Diagnostics");
    assert.equal(await page.locator(".cs-canvas-hud > span").count(), 0, "Idle canvas HUD span should be removed");
    assert.equal(await page.locator("section.cs-shell > header.cs-topbar").getByRole("button", { name: "Details" }).count(), 0);
    assert.equal(await page.locator("section.cs-shell > header.cs-topbar").getByRole("button", { name: /Meters/ }).count(), 0);
    assert.equal(await page.locator("section.cs-shell > header.cs-topbar").getByRole("button", { name: "Save JSON" }).count(), 0);
    assert.equal(await page.locator("section.cs-shell > header.cs-topbar").getByRole("button", { name: "Load JSON" }).count(), 0);

    // Ensure no fixed right dock exists and no Select/Wire/Delete mode switcher exists
    assert.equal(await page.locator("aside.cs-dock").count(), 0, "Fixed right dock should be removed");
    assert.equal(await page.getByRole("button", { name: "Select / Move" }).count(), 0, "Workspace should be modeless");

    // 1. Load RC Low-Pass Filter: live on-canvas readout + clicking VM1 opens near-element Measurement Probes popup
    await page.getByLabel("Preset circuit").selectOption("rc-lowpass");
    const vm1Comp = page.locator("g.cs-comp").filter({ hasText: "VM1" });
    await page.waitForFunction(() => {
      const vm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("VM1"));
      return vm && /5\.\d{2}|6\.\d{2}\s*Vrms/.test(vm.textContent || "");
    });

    await vm1Comp.click();
    const metersPopup = page.getByRole("region", { name: "Measurement Probes Popup" });
    await metersPopup.waitFor();
    const vmBox = await vm1Comp.boundingBox();
    const metersBox = await metersPopup.boundingBox();
    const wrapBox = await page.locator(".cs-canvas-wrap").boundingBox();
    assert.ok(vmBox && metersBox && wrapBox, "Should measure bounding boxes for anchored popup");
    assert.ok(
      Math.abs(metersBox.x - vmBox.x) < 420 && Math.abs(metersBox.y - vmBox.y) < 320,
      "Measurement popup should anchor near the clicked meter element",
    );
    assert.ok(
      metersBox.x >= wrapBox.x && metersBox.x + metersBox.width <= wrapBox.x + wrapBox.width + 2,
      "Anchored popup should remain inside canvas wrapper bounds",
    );

    await page.waitForFunction(() => {
      const cards = [...document.querySelectorAll(".cs-meter-card")];
      const vm = cards.find(c => c.textContent?.includes("VM1"));
      return vm && /AC RMS[0-9]+\.[0-9]+ V/.test(vm.textContent || "");
    });
    const vmRcText = await metersPopup.locator(".cs-meter-card").filter({ hasText: "VM1" }).innerText();
    assert.match(vmRcText, /AC RMS\s*5\.\d{2,3}|6\.\d{2,3}/);
    assert.match(vmRcText, /THD\s*0\.\d%/);

    // Movable small window test: drag .cs-float-head -> window moves
    const headBox = await metersPopup.locator(".cs-float-head").boundingBox();
    assert.ok(headBox);
    await page.mouse.move(headBox.x + headBox.width * 0.4, headBox.y + headBox.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(headBox.x + headBox.width * 0.4 + 90, headBox.y + headBox.height * 0.5 + 50, { steps: 5 });
    await page.mouse.up();
    const movedMetersBox = await metersPopup.boundingBox();
    assert.ok(movedMetersBox);
    assert.ok(
      Math.abs(movedMetersBox.x - metersBox.x) > 40 || Math.abs(movedMetersBox.y - metersBox.y) > 25,
      "Dragging small window header should move popup",
    );

    // Persistence check: clicking empty canvas, wire, or Escape MUST NOT close small popup until '×' is clicked
    const canvasBox = await page.locator("svg.cs-canvas").boundingBox();
    assert.ok(canvasBox);
    await page.mouse.click(canvasBox.x + 28, canvasBox.y + 28);
    await page.keyboard.press("Escape");
    assert.equal(await metersPopup.isVisible(), true, "Small popup must stay open until '×' is pressed");

    await metersPopup.getByRole("button", { name: "Close meters popup" }).click();
    await metersPopup.waitFor({ state: "detached" });

    // Spectral Characteristics Analyzer on RC Low-Pass Filter (f_-3dB ~ 159 Hz + KaTeX equations + windowing + export)
    await page.getByRole("button", { name: "Spectrum" }).click();
    const specModal = page.getByRole("dialog", { name: "Spectral Characteristics Analyzer" });
    await specModal.waitFor();
    assert.ok((await specModal.locator(".cs-spectrum-formulas .katex").count()) >= 1, "LaTeX formulas should render in Spectrum Analyzer");
    await page.waitForFunction(() => {
      const box = document.querySelector(".cs-spectrum-metrics")?.textContent || "";
      return box.includes("159.") && box.includes("100.0 Hz");
    });

    // Test spectrum canvas (x, y) hover inspection
    const specCanvas = specModal.locator("canvas.cs-spectrum-canvas");
    const specBox = await specCanvas.boundingBox();
    assert.ok(specBox);
    await page.mouse.move(specBox.x + specBox.width * 0.45, specBox.y + specBox.height * 0.35);

    // Switch window function & toggle Snap Peak
    await specModal.locator('select[aria-label="FFT window function"]').selectOption("blackman");
    await specModal.getByRole("button", { name: "Snap Peak" }).click();
    assert.equal(await specModal.getByRole("button", { name: /Export PNG/ }).count(), 1);
    await specModal.getByRole("button", { name: /Export PNG/ }).click();

    await specModal.getByRole("button", { name: "Bode (AC)" }).click();
    await specModal.getByRole("button", { name: "FFT / PSD" }).click();
    await specModal.getByRole("button", { name: "Split" }).click();
    await specModal.getByRole("button", { name: "Close spectral analyzer" }).click();
    await specModal.waitFor({ state: "detached" });

    // Zoom check: plain scroll wheel (ctrlKey=false) MUST NOT zoom; two-finger spread (ctrlKey=true) MUST zoom
    const zoomBtn = page.locator(".cs-zoom-controls button").nth(1);
    assert.equal((await zoomBtn.innerText()).trim(), "100%");
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    await page.mouse.wheel(0, -240);
    assert.equal((await zoomBtn.innerText()).trim(), "100%", "Plain scroll wheel must not zoom");

    await page.evaluate(() => {
      const svg = document.querySelector("svg.cs-canvas");
      const r = svg.getBoundingClientRect();
      svg.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: -120,
          ctrlKey: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    const zoomedText = (await zoomBtn.innerText()).trim();
    assert.notEqual(zoomedText, "100%", "Two-finger spread/pinch gesture should zoom");
    await zoomBtn.click(); // reset back to 100%
    assert.equal((await zoomBtn.innerText()).trim(), "100%");

    // Touch OSC directly on schematic -> near-element prompt asking for visual
    const oscComp = page.locator("g.cs-comp").filter({ hasText: "OSC1" });
    await oscComp.click();
    const promptDlg = page.getByRole("dialog", { name: "Oscilloscope Visual Prompt" });
    await promptDlg.waitFor();
    const oscBox = await oscComp.boundingBox();
    const promptBox = await promptDlg.boundingBox();
    assert.ok(oscBox && promptBox && Math.abs(promptBox.x - oscBox.x) < 420);
    await promptDlg.getByRole("button", { name: "View Oscilloscope Visual" }).click();

    const oscModal = page.getByRole("dialog", { name: "2-Channel Oscilloscope Visual" });
    await oscModal.waitFor();
    await page.waitForFunction(() => {
      const text = document.querySelector(".cs-modal-lg .cs-scope-readouts")?.textContent || "";
      return text.includes("Vpp") && !/\b0\.00 Vpp/.test(text);
    });
    const scopeText = await oscModal.locator(".cs-scope-readouts").innerText();
    assert.match(scopeText, /CH1[\s\S]*?(19\.9\d|20\.00) Vpp[\s\S]*?100\.0 Hz/);
    assert.match(scopeText, /CH2[\s\S]*?(16\.\d{2}|17\.\d{2}) Vpp/);

    // Test Oscilloscope (x, y) hover cursor tracking
    const scopeCanvas = oscModal.locator("canvas.cs-scope-canvas");
    const sBox = await scopeCanvas.boundingBox();
    assert.ok(sBox);
    await page.mouse.move(sBox.x + sBox.width * 0.45, sBox.y + sBox.height * 0.45);

    // Test Dual Measurement Cursors (A & B)
    await oscModal.getByRole("button", { name: "Cursors" }).click();
    const cursorBar = oscModal.locator(".cs-scope-cursor-bar");
    await cursorBar.waitFor();
    assert.match(await cursorBar.innerText(), /Δt:/);

    // Test Math Channel & XY Lissajous
    await oscModal.locator('select[aria-label="Oscilloscope math channel"]').selectOption("add");
    await oscModal.getByRole("button", { name: /XY/ }).click();
    await oscModal.getByRole("button", { name: "FFT" }).click();
    await oscModal.getByRole("button", { name: "Split" }).click();
    await oscModal.getByRole("button", { name: "Time" }).click();

    // Test Export PNG button
    assert.equal(await oscModal.getByRole("button", { name: /Export PNG/ }).count(), 1);
    await oscModal.getByRole("button", { name: /Export PNG/ }).click();

    await oscModal.getByRole("button", { name: "Close oscilloscope visual" }).click();
    await oscModal.waitFor({ state: "detached" });

    // 2. Single-click R1 opens near-element Component Inherent Details Popup with KaTeX formula; stays open on canvas click until '×'
    const r1Comp = page.locator("g.cs-comp").filter({ hasText: "R1" }).first();
    await r1Comp.click();
    const detailsPopup = page.getByRole("region", { name: "Component Inherent Details Popup" });
    await detailsPopup.waitFor();
    await detailsPopup.locator(".cs-inherent-grid").waitFor();
    assert.ok((await detailsPopup.locator(".cs-comp-formula .katex").count()) >= 1, "Component formula should render with KaTeX");
    await page.mouse.click(canvasBox.x + 28, canvasBox.y + 28);
    assert.equal(await detailsPopup.isVisible(), true, "Details popup must remain open on empty canvas click");

    const inherentText = await detailsPopup.locator(".cs-inherent-grid").innerText();
    assert.match(inherentText, /Model[\s\S]*Ideal/i);
    assert.match(inherentText, /Resistance[\s\S]*1\.00 kΩ/);

    await r1Comp.dblclick();
    const editDlg = page.getByRole("dialog", { name: /Resistor Inherent Parameters/ });
    await editDlg.waitFor();
    assert.ok((await editDlg.locator(".cs-comp-formula .katex").count()) >= 1, "Editor formula should render with KaTeX");
    await editDlg.getByRole("button", { name: "Realistic" }).click();
    await editDlg.getByText("Lead ESL (nH)").waitFor();
    await editDlg.getByRole("button", { name: "Close component parameters popup" }).click();
    await editDlg.waitFor({ state: "detached" });
    assert.match((await r1Comp.textContent()) || "", /R1 · R/);

    // 3. Collapsible & searchable Left Circuit Elements Sidebar + Noise Signal part
    await page.getByRole("button", { name: "Collapse circuit elements sidebar" }).click();
    await page.locator(".cs-palette-rail").waitFor();
    await page.locator('button[title="Expand circuit elements sidebar"]').click();
    await page.locator(".cs-palette").waitFor();

    await page.locator('button[title="Place Noise Signal"]').waitFor();
    await page.locator('button[title="Place Varactor Diode"]').waitFor();
    await page.locator('button[title="Place Function / Pulse Gen"]').waitFor();
    await page.locator('button[title="Place Incandescent Lamp"]').waitFor();
    await page.locator('button[title="Place SPDT Toggle Switch"]').waitFor();
    await page.locator('button[title="Place Voltage Comparator"]').waitFor();

    // 4. Voltage Divider: Wire single-press moves the wire in BOTH axes (horizontal & vertical); double-press creates a junction node
    await page.getByLabel("Preset circuit").selectOption("voltage-divider");
    await page.locator("g.cs-comp").filter({ hasText: "VM1" }).click();
    await metersPopup.waitFor();
    await page.waitForFunction(() => {
      const vm = [...document.querySelectorAll(".cs-meter-card")].find(c => c.textContent?.includes("VM1"));
      return vm && vm.textContent.includes("5.453 V");
    });

    await page.locator(".cs-switch-hit").click();
    await page.waitForFunction(() => {
      const vm = [...document.querySelectorAll(".cs-meter-card")].find(c => c.textContent?.includes("VM1"));
      return vm && vm.textContent.includes("0.000 V");
    });

    await page.locator(".cs-switch-hit").click();
    await page.waitForFunction(() => {
      const vm = [...document.querySelectorAll(".cs-meter-card")].find(c => c.textContent?.includes("VM1"));
      return vm && vm.textContent.includes("5.453 V");
    });
    await metersPopup.getByRole("button", { name: "Close meters popup" }).click();

    const initialCompsCount = await page.locator("g.cs-comp").count();
    const wireInfo = await page.evaluate(() => {
      const paths = [...document.querySelectorAll("g.cs-wire-group path.cs-wire-line")];
      for (let i = 0; i < paths.length; i++) {
        const p = paths[i];
        const len = p.getTotalLength();
        if (len < 70) continue;
        const mid = p.getPointAtLength(len * 0.5);
        const ctm = p.getScreenCTM();
        if (!ctm) continue;
        return {
          idx: i,
          x: mid.x * ctm.a + ctm.e,
          y: mid.y * ctm.d + ctm.f,
          dBefore: p.getAttribute("d"),
        };
      }
      return null;
    });
    assert.ok(wireInfo, "Should find a wire midpoint");

    // Hovering a wire must NOT show wire tap ring; dragging horizontally AND vertically moves wire in both axes without creating a node
    await page.mouse.move(wireInfo.x, wireInfo.y);
    assert.equal(await page.locator(".cs-wire-tap-ring").count(), 0, "Plain hover over wire must not show tap ring");
    await page.mouse.down();
    await page.mouse.move(wireInfo.x + 40, wireInfo.y, { steps: 5 });
    await page.mouse.up();
    assert.equal(await page.locator("g.cs-comp").count(), initialCompsCount, "Horizontal wire drag must NOT create a junction node");
    const dAfterHoriz = await page.locator("g.cs-wire-group path.cs-wire-line").nth(wireInfo.idx).getAttribute("d");
    assert.notEqual(dAfterHoriz, wireInfo.dBefore, "Dragging wire horizontally should update wire path");

    const horizMidPt = await page.evaluate(idx => {
      const p = document.querySelectorAll("g.cs-wire-group path.cs-wire-line")[idx];
      const len = p.getTotalLength();
      const mid = p.getPointAtLength(len * 0.5);
      const ctm = p.getScreenCTM();
      return { x: mid.x * ctm.a + ctm.e, y: mid.y * ctm.d + ctm.f };
    }, wireInfo.idx);
    await page.mouse.move(horizMidPt.x, horizMidPt.y);
    await page.mouse.down();
    await page.mouse.move(horizMidPt.x, horizMidPt.y + 40, { steps: 5 });
    await page.mouse.up();
    assert.equal(await page.locator("g.cs-comp").count(), initialCompsCount, "Vertical wire drag must NOT create a junction node");
    const dAfterVert = await page.locator("g.cs-wire-group path.cs-wire-line").nth(wireInfo.idx).getAttribute("d");
    assert.notEqual(dAfterVert, dAfterHoriz, "Dragging wire vertically should also update wire path");

    // Double-pressing a wire creates a junction node
    const movedWirePt = await page.evaluate(idx => {
      const p = document.querySelectorAll("g.cs-wire-group path.cs-wire-line")[idx];
      const len = p.getTotalLength();
      const mid = p.getPointAtLength(len * 0.5);
      const ctm = p.getScreenCTM();
      return { x: mid.x * ctm.a + ctm.e, y: mid.y * ctm.d + ctm.f };
    }, wireInfo.idx);
    await page.mouse.dblclick(movedWirePt.x, movedWirePt.y);
    const afterTapCompsCount = await page.locator("g.cs-comp").count();
    assert.equal(afterTapCompsCount, initialCompsCount + 1, "Double-pressing wire should create a junction node");

    // 5. Noise Signal & RC Filter Preset
    await page.getByLabel("Preset circuit").selectOption("noise-filter");
    await page.locator("g.cs-comp").filter({ hasText: "VM1" }).click();
    await metersPopup.waitFor();
    await page.waitForFunction(() => {
      const vm = [...document.querySelectorAll(".cs-meter-card")].find(c => c.textContent?.includes("VM1"));
      return vm && /AC RMS\s*0\.[1-9]\d{2} V/.test(vm.textContent || "");
    });
    await metersPopup.getByRole("button", { name: "Close meters popup" }).click();

    // Test Spectrum Analyzer on Noise Signal circuit (FFT / PSD view)
    await page.getByRole("button", { name: "Spectrum" }).click();
    await specModal.waitFor();
    await specModal.getByRole("button", { name: "FFT / PSD" }).click();
    await page.waitForFunction(() => {
      const txt = document.querySelector(".cs-spectrum-metrics")?.textContent || "";
      return txt.includes("dBV") && txt.includes("1.6 kHz");
    });
    await specModal.getByRole("button", { name: "Close spectral analyzer" }).click();

    // 6. Core RLC + Rectifier + OpAmp presets
    await page.getByLabel("Preset circuit").selectOption("rlc-series");
    await page.locator("g.cs-comp").filter({ hasText: "WM1" }).click();
    await page.waitForFunction(() => {
      const wm = [...document.querySelectorAll(".cs-meter-card")].find(c => c.textContent?.includes("WM1"));
      return wm && wm.textContent.includes("PF") && wm.textContent.includes("VAR") && wm.textContent.includes("Lead");
    });
    await metersPopup.getByRole("button", { name: "Close meters popup" }).click();

    // 7. All 6 Modulation & Demodulation Presets via ngspice WASM
    const modPresetIds = [
      "am-dsb-fc",
      "am-dsb-sc",
      "ssb-filter",
      "vsb-filter",
      "fm-varactor",
      "pm-varactor",
    ];
    for (const pid of modPresetIds) {
      await page.getByLabel("Preset circuit").selectOption(pid);
      await page.getByRole("button", { name: "OSC Visual" }).waitFor();
      await page.getByRole("button", { name: "OSC Visual" }).click();
      const modal = page.getByRole("dialog", { name: "2-Channel Oscilloscope Visual" });
      await modal.waitFor();
      await page.waitForFunction(() => {
        const rd = document.querySelector(".cs-modal-lg .cs-scope-readouts")?.textContent || "";
        return /CH1[\s\S]*?([1-9]\d*\.\d{2}|0\.[2-9]\d) Vpp/.test(rd) &&
               /CH2[\s\S]*?([1-9]\d*\.\d{2}|0\.[2-9]\d) Vpp/.test(rd);
      });
      const errCount = await page.locator(".cs-diag.error").count();
      assert.equal(errCount, 0, `${pid} should not produce ngspice diagnostic errors`);
      await modal.getByRole("button", { name: "Close oscilloscope visual" }).click();
      await modal.waitFor({ state: "detached" });
    }

    // 8. Responsive schematic icons (fixing pulse_source triangle update bug from attached image)
    await page.getByRole("button", { name: "Clear" }).click();
    await page.locator('button[title="Place Function / Pulse Gen"]').click();
    await page.locator("svg.cs-canvas").click({ position: { x: 260, y: 200 } });
    const pulseComp = page.locator("g.cs-comp").filter({ hasText: "VG1" }).first();
    await pulseComp.waitFor();
    const initialSquarePath = await pulseComp.locator('path[data-waveform="square"]').getAttribute("d");
    assert.ok(initialSquarePath, "Pulse generator should initially render square waveform icon");
    await pulseComp.dblclick();
    const pulseEdit = page.getByRole("dialog", { name: /Pulse.*Inherent Parameters/ });
    await pulseEdit.waitFor();
    await pulseEdit.locator("select").first().selectOption("triangle");
    await pulseEdit.getByRole("button", { name: "Close component parameters popup" }).click();
    const triPath = await pulseComp.locator('path[data-waveform="triangle"]').getAttribute("d");
    assert.ok(triPath && triPath !== initialSquarePath, "Pulse generator SVG icon should update to triangle path");
    assert.match((await pulseComp.textContent()) || "", /TRIANGLE/);

    // 9. Reference AM / FM / PM Modulated Source & Frequency Counter preset
    await page.getByLabel("Preset circuit").selectOption("mod-ref-testbench");
    const fmComp = page.locator("g.cs-comp").filter({ hasText: "FM1" });
    await page.waitForFunction(() => {
      const fm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("FM1"));
      return fm && /9\.\d|10\.0\s*kHz/.test(fm.textContent || "");
    });
    await fmComp.click();
    await metersPopup.waitFor();
    const fmCardText = await metersPopup.locator(".cs-meter-card").filter({ hasText: "FM1" }).innerText();
    assert.match(fmCardText, /10\.0\d kHz|9\.9\d kHz/);
    await metersPopup.getByRole("button", { name: "Close meters popup" }).click();

    // Switch reference mod_source between AM -> FM and verify symbol + summary respond
    const modSrc = page.locator("g.cs-comp").filter({ hasText: "VM1" }).first();
    await modSrc.dblclick();
    const modEdit = page.getByRole("dialog", { name: /AM \/ FM \/ PM Signal Source Inherent Parameters/ });
    await modEdit.waitFor();
    await modEdit.locator("select").first().selectOption("fm");
    await modEdit.getByText(/FM Index β/).waitFor();
    await modEdit.getByRole("button", { name: "Close component parameters popup" }).click();
    assert.equal(await modSrc.locator('g[data-modtype="fm"]').count(), 1, "mod_source icon should switch to FM");

    // 10. Wireless AM Mic Transmitter & Antenna Receiver + Audio Clip Upload inside Mic popup
    await page.getByLabel("Preset circuit").selectOption("wireless-am-link");
    await page.waitForFunction(() => {
      const fm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("FM1"));
      return fm && /15\.0|14\.9/.test(fm.textContent || "");
    });
    const micComp = page.locator("g.cs-comp").filter({ hasText: "MIC1" }).first();
    await micComp.dblclick();
    const micEdit = page.getByRole("dialog", { name: /Microphone.*Inherent Parameters/ });
    await micEdit.waitFor();
    await micEdit.getByRole("button", { name: "Upload" }).click();

    // Synthesize a valid 16-bit PCM RIFF/WAV buffer for 600 Hz voice test clip
    const wavBytes = (() => {
      const sr = 8000;
      const numSamples = 400;
      const buf = Buffer.alloc(44 + numSamples * 2);
      buf.write("RIFF", 0);
      buf.writeUInt32LE(36 + numSamples * 2, 4);
      buf.write("WAVE", 8);
      buf.write("fmt ", 12);
      buf.writeUInt32LE(16, 16);
      buf.writeUInt16LE(1, 20);
      buf.writeUInt16LE(1, 22);
      buf.writeUInt32LE(sr, 24);
      buf.writeUInt32LE(sr * 2, 28);
      buf.writeUInt16LE(2, 32);
      buf.writeUInt16LE(16, 34);
      buf.write("data", 36);
      buf.writeUInt32LE(numSamples * 2, 40);
      for (let i = 0; i < numSamples; i++) {
        const s = Math.round(22000 * Math.sin((2 * Math.PI * 600 * i) / sr));
        buf.writeInt16LE(s, 44 + i * 2);
      }
      return buf;
    })();
    await micEdit.locator('input[aria-label="Upload microphone audio clip"]').setInputFiles({
      name: "voice_600hz.wav",
      mimeType: "audio/wav",
      buffer: wavBytes,
    });
    await micEdit.getByText(/Loaded:\s*voice_600hz\.wav/).waitFor();
    await micEdit.locator('svg[aria-label="Microphone captured waveform"]').waitFor();
    await micEdit.getByRole("button", { name: "Close component parameters popup" }).click();
    assert.equal(await page.locator(".cs-diag.error").count(), 0, "Uploaded Mic audio clip should simulate cleanly");

    // 11. 50-Ohm Coax Transmission Line & Matched Antenna
    await page.getByLabel("Preset circuit").selectOption("coax-impedance-match");
    await page.waitForFunction(() => {
      const wm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("WM1"));
      const fm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("FM1"));
      return wm && wm.textContent.includes("0.09 W") && fm && /20\.0\s*kHz/.test(fm.textContent || "");
    });

    // 12. SPDT Relay & I^2*t Thermal Fuse Protection Preset (Normal -> Overload Trip -> Clear fault & Reset)
    await page.getByLabel("Preset circuit").selectOption("relay-fuse-protection");
    await page.waitForFunction(() => {
      const rl = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("RL1"));
      const vm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("VM1"));
      return rl && rl.textContent.includes("COM→NO") && vm && /11\.9\d V/.test(vm.textContent || "");
    });
    const fuseComp = page.locator("g.cs-comp").filter({ hasText: "F1" }).first();
    assert.equal(await fuseComp.locator('g[data-blown="false"]').count(), 1, "Fuse should start intact");

    // Click PB_FAULT plunger on schematic to trigger overload fault -> Fuse melts open
    const pbFault = page.locator("g.cs-comp").filter({ hasText: "PB_FAULT" }).first();
    await pbFault.locator(".cs-switch-hit").click();
    await page.waitForFunction(() => {
      const f = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("F1"));
      const vm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("VM1"));
      return f && f.textContent.includes("BLOWN") && vm && vm.textContent.includes("0.00 V");
    });
    assert.equal(await fuseComp.locator('g[data-blown="true"]').count(), 1, "Blown fuse symbol should open visually");

    // Verify F1 editor shows live thermally blown status, then release PB_FAULT and test manual Blow/Reset
    await fuseComp.dblclick();
    const fuseEdit = page.getByRole("dialog", { name: /Fuse Inherent Parameters/ });
    await fuseEdit.waitFor();
    await fuseEdit.getByRole("button", { name: /BLOWN — Reset Fuse/ }).waitFor();
    await fuseEdit.getByRole("button", { name: "Close component parameters popup" }).click();

    await pbFault.locator(".cs-switch-hit").click();
    await page.waitForFunction(() => {
      const f = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("F1"));
      const vm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("VM1"));
      return f && !f.textContent.includes("BLOWN") && vm && /11\.9\d V/.test(vm.textContent || "");
    });

    await fuseComp.dblclick();
    await fuseEdit.waitFor();
    await fuseEdit.getByRole("button", { name: /Intact \(Blow Now\)/ }).click();
    await page.waitForFunction(() => {
      const f = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("F1"));
      return f && f.textContent.includes("BLOWN");
    });
    await fuseEdit.getByRole("button", { name: /BLOWN — Reset Fuse/ }).click();
    await fuseEdit.getByRole("button", { name: "Close component parameters popup" }).click();
    await page.waitForFunction(() => {
      const f = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("F1"));
      const vm = [...document.querySelectorAll("g.cs-comp")].find(c => c.textContent?.includes("VM1"));
      return f && !f.textContent.includes("BLOWN") && vm && /11\.9\d V/.test(vm.textContent || "");
    });

    // 13. Digital System Communications Presets (ASK/OOK, BPSK, BFSK VCO, Manchester + DFF) & Logic Gate symbol responsiveness
    const digitalPresetIds = [
      "ask-ook-link",
      "bpsk-coherent-link",
      "bfsk-vco-demod",
      "manchester-dff-codec",
    ];
    for (const pid of digitalPresetIds) {
      await page.getByLabel("Preset circuit").selectOption(pid);
      await page.getByRole("button", { name: "OSC Visual" }).waitFor();
      await page.getByRole("button", { name: "OSC Visual" }).click();
      const modal = page.getByRole("dialog", { name: "2-Channel Oscilloscope Visual" });
      await modal.waitFor();
      await page.waitForFunction(() => {
        const rd = document.querySelector(".cs-modal-lg .cs-scope-readouts")?.textContent || "";
        return /CH1[\s\S]*?([1-9]\d*\.\d{2}|0\.[2-9]\d) Vpp/.test(rd) &&
               /CH2[\s\S]*?([1-9]\d*\.\d{2}|0\.[2-9]\d) Vpp/.test(rd);
      });
      assert.equal(await page.locator(".cs-diag.error").count(), 0, `${pid} should not produce ngspice diagnostic errors`);
      await modal.getByRole("button", { name: "Close oscilloscope visual" }).click();
      await modal.waitFor({ state: "detached" });
    }

    // Place a Digital Logic Gate and verify switching XOR -> AND -> NOT updates SVG icon & label
    await page.getByRole("button", { name: "Clear" }).click();
    await page.locator('button[title="Place Digital Logic Gate"]').click();
    await page.locator("svg.cs-canvas").click({ position: { x: 260, y: 200 } });
    const lgComp = page.locator("g.cs-comp").filter({ hasText: "LG1" }).first();
    await lgComp.waitFor();
    assert.equal(await lgComp.locator('g[data-gatetype="xor"]').count(), 1);
    await lgComp.dblclick();
    const lgEdit = page.getByRole("dialog", { name: /Digital Logic Gate Inherent Parameters/ });
    await lgEdit.waitFor();
    await lgEdit.locator("select").first().selectOption("not");
    await lgEdit.getByRole("button", { name: "Close component parameters popup" }).click();
    assert.equal(await lgComp.locator('g[data-gatetype="not"]').count(), 1, "Logic Gate SVG icon should update to NOT");
    assert.match((await lgComp.textContent()) || "", /NOT/);

    // 14. Missing ground floating diagnostic popup check after Clear + placing Lamp
    await page.getByRole("button", { name: "Clear" }).click();
    await page.locator('button[title="Place Incandescent Lamp"]').click();
    await page.locator("svg.cs-canvas").click({ position: { x: 240, y: 200 } });
    const diagPopup = page.getByRole("region", { name: "Circuit Diagnostics Popup" });
    await diagPopup.waitFor();
    await diagPopup.getByText(/No Ground \(0 V\) reference connected/).waitFor();

    // 14. Mobile viewport overflow check
    await page.setViewportSize({ width: 375, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
