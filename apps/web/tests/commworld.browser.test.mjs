import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

test('CommWorld command panel, scene, controls, audio and manual edits', { timeout: 240000 }, async () => {
  const server = process.env.OPENEE_DEV ? await (await createServer({server:{host:'127.0.0.1',port:0}})).listen() : await preview({preview: {host: '127.0.0.1', port: 0}});
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: {width: 1280, height: 900} });
    const errors = [], downloads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/huggingface\.co|classifier\.worker|ort-wasm/.test(request.url())) downloads.push(request.url());
    });
    await page.addInitScript(() => {
      window.patches = [];
      window.addEventListener('openee-commworld-params', event => window.patches.push(event.detail));
    });
    const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/#/labs/commworld';
    await page.goto(url);
    // The active receiver stays in the exposed part of the town on either layout.
    const marker = page.locator('[data-receiver]');
    const course = page.getByRole('region', {name: 'Course mode'});
    await page.getByRole('button', {name: 'Behind the hill'}).click();
    await page.locator('[data-receiver="remote"]').waitFor();
    const courseBox = await course.boundingBox();
    const pin = await marker.boundingBox();
    assert.ok(courseBox && pin && pin.x + pin.width < courseBox.x);
    await page.setViewportSize({width: 390, height: 840});
    await page.waitForFunction(() => {
      const pin = document.querySelector('[data-receiver]').getBoundingClientRect();
      const course = document.querySelector('section[aria-label="Course mode"]').getBoundingClientRect();
      return pin.width > 0 && pin.right <= innerWidth && pin.bottom < course.top;
    });
    await page.getByRole('button', {name: 'Layers', exact: true}).click();
    const toggle = page.getByRole('checkbox', {name: 'Active Receiver Label'});
    await toggle.uncheck();
    assert.equal(await marker.count(), 0);
    await toggle.check();
    await page.getByRole('button', {name: 'Close layers menu'}).click();
    await page.setViewportSize({width: 1280, height: 900});
    // The rest of the test drives the full control dock.
    await page.getByRole('button', {name:'All controls'}).click();
    await page.getByRole('button', {name:'Reset CommWorld simulation'}).click();
    await page.evaluate(() => { window.patches = []; });
    const button = name => page.getByRole('button', {name, exact:true});
    const tab = name => page.getByRole('tab', {name});
    await button('OpenEE AI').click();
    const input = page.getByLabel('Simulation command', {exact:true});
    await input.waitFor();
    assert.deepEqual(downloads, []);
    const send = async (value, reply) => {
      await input.fill(value);
      await input.press('Enter');
      await page.getByRole('region', {name:'Simulation commands'}).getByText(reply).first().waitFor({timeout:90000});
    };
    await send('Set carrier to 12 kHz', 'Set carrier frequency to 12 kHz.');
    await page.getByText(/AM · 12.00 kHz/).first().waitFor();
    await tab('Modulation').click();
    const carrier = page.locator('input[type=range][min="4500"]');
    assert.equal(await carrier.inputValue(), '12000');
    await send('Set power to 900 W', 'Unchanged.');
    assert.deepEqual(await page.evaluate(() => window.patches), [{fcHz:12000}]);
    await button('Undo').click();
    await page.getByText('Undid the last AI command.').waitFor();
    assert.equal(await carrier.inputValue(), '10000');
    await send('Show the coverage map', 'Enabled coverage map.');
    await page.getByText('SNR Coverage Map').waitFor();
    await send('Tune the car radio to the transmitter', /Tuned Car radio/);
    await button('Close commands').click();
    await tab('Receivers').click();
    await button('Play Car Audio').click();
    await tab('TX & Audio').click();
    await page.getByText(/Playing Car demodulated audio/).first().waitFor();
    await tab('Receivers').click();
    await button('Park').click();
    await page.getByText(/AM · 10.00 kHz · Park/).first().waitFor();
    await page.setViewportSize({width:390, height:800});
    await button('OpenEE AI').click();
    const panel = await page.getByRole('region', {name:'Simulation commands'}).boundingBox();
    assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= 390);
    await page.getByRole('region', {name: 'Simulation commands'}).getByText(/Ready · /).waitFor({timeout: 5000});
    if (!process.env.OPENEE_DEV) {
      const cached = await page.evaluate(async () => {
        const cache = await caches.open('openee-ai-v1');
        return (await cache.keys()).map(request => request.url);
      });
      assert.equal(cached.filter(url => url.startsWith('https://huggingface.co/')).length, 4);
      assert.ok(cached.some(url => url.endsWith('.wasm')));
      // Force a new worker, with external downloads unavailable.
      await page.route('https://huggingface.co/**', route => route.abort());
      await page.route('**/*.wasm', route => route.abort());
      await page.setViewportSize({width:1280,height:900});
      await page.reload();
      await button('OpenEE AI').click();
      await send('Set FM deviation to 3 kHz and increase channel noise', /frequency deviation to 3 kHz/);
      assert.equal(await page.evaluate(() => window.patches.at(-1).deltaFHz), 3000);
      await send('Set the carrier to 10 kHz, message frequency to 500 Hz and amplitude to 2 volts.',
        /message frequency to 500 Hz, set message amplitude to 2 V/);
      assert.deepEqual(await page.evaluate(() => window.patches.at(-1)), {fmHz:500, AmV:2});
      await send('Set AM modulation index to 0.8.', /modulation index to 0.8/);
      await send('Double it', /modulation index to 1.6/);
      await send('Undo', /Undid the last AI command/);
      assert.equal(await page.evaluate(() => window.patches.at(-1).mu), .8);
      await send('Show me overmodulation', 'Loaded AM Overmodulation.');
      await send('Follow the car', /Selected follow-car camera/);
      await send('Show me inside the receiver', /Opened receiver X-ray/);
      await send('Reset the simulation', /Reset CommWorld/);
      assert.equal(await page.evaluate(() => window.patches.at(-1).mu), .75);
      await send('Make the radio louder and turn the static down', /volume to 0.8, set channel noise to 0.03/);
      await send('Tune in to City Radio', /Tuned to City Radio at 9 kHz/);
      await send('Set car speed to 2x', /Set car speed to 2×/);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    if (process.env.OPENEE_DEV) await server.close();
    else await new Promise(resolve => server.httpServer.close(resolve));
  }
});
