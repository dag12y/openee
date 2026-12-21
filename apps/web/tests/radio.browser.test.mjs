import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright-core';

test(
  'live radio, retuning, changes without restart, challenges and local explanations',
  { timeout: 120000 },
  async () => {
    const server = process.env.OPENEE_DEV
      ? await (await createServer({ server: { host: '127.0.0.1', port: 0 } })).listen()
      : await preview({ preview: { host: '127.0.0.1', port: 0 } });
    let browser;
    try {
      browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
        args: ['--enable-unsafe-swiftshader'],
      });
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        window.creations = 0;
        window.AudioWorkletNode = class extends AudioWorkletNode {
          constructor(...args) {
            super(...args);
            window.creations++;
            this.port.addEventListener('message', ({ data }) => {
              window.revision = data.revision;
              window.level = Math.max(...data.frame.recovered.map(Math.abs));
            });
            this.port.start();
          }
        };
      });
      const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
      const button = (name) => page.getByRole('button', { name, exact: true }).click();
      await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/#/labs/commworld');
      // Leave Course mode and start from the default radio settings.
      await button('All controls');
      await button('Reset CommWorld simulation');
      await tab('Stations');
      await button('Listen live');
      await page.waitForFunction(() => window.level > 0);
      const rev = await page.evaluate(() => window.revision);
      await page.getByRole('button', { name: /University · 6 kHz/ }).click();
      await page.waitForFunction((r) => window.revision > r, rev);
      assert.equal(await page.getByLabel('Station dial').inputValue(), '6000');
      await tab('Environment');
      await button('Directional antenna');
      await button('Add barrier');
      await tab('Receivers');
      await button('Car');
      await page.getByLabel(/^Volume/).fill('0');
      await page.waitForFunction(() => window.level === 0);
      await page.getByLabel(/^Volume/).fill('0.5');
      await page.waitForFunction(() => window.level > 0);
      await tab('Monitor');
      await page.locator('span').filter({ hasText: /Car · Live · Studio link/ }).waitFor();
      await tab('Modulation');
      await button('FM');
      await page
        .getByText(/FM · 10.00 kHz · Car/)
        .first()
        .waitFor();
      assert.equal(await page.evaluate(() => window.creations), 1);
      await tab('Stations');
      await button('Stop radio');
      await tab('Challenges');
      await button('Restore reception');
      await tab('Receivers');
      await button('Tune to f꜀');
      await tab('Challenges');
      await page.getByText(/Solved/).waitFor();
      await button('OpenEE AI');
      const input = page.getByLabel('Simulation command', { exact: true });
      await input.fill('Why is the car radio noisy?');
      await input.press('Enter');
      await page.getByText(/Car studio SNR is/).waitFor();
      await input.fill('Show me why AM overmodulation happens.');
      await input.press('Enter');
      await page.getByText(/a full negative peak reverses/).waitFor();
      await button('Close commands');
      await page
        .getByText(/Overmodulated/)
        .first()
        .waitFor();
      await page.setViewportSize({ width: 390, height: 800 });
      await tab('Stations');
      await page.getByRole('button', { name: /City · 9 kHz/ }).click();
      assert.equal(await page.getByLabel('Station dial').inputValue(), '9000');
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      if (process.env.OPENEE_DEV) await server.close();
      else await new Promise((resolve) => server.httpServer.close(resolve));
    }
  },
);
