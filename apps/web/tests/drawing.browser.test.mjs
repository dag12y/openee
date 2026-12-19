import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

test('Draw actual editable circuits, preserve work, simulate and undo', {timeout:120000}, async () => {
  const server = await preview({preview:{host:'127.0.0.1',port:0}});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    const open = () => page.getByRole('button', {name:'OpenEE AI',exact:true}).click();
    const send = async text => {
      const input = page.getByLabel('Simulation command',{exact:true});
      await input.fill(text);
      await input.press('Enter');
    };
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('openee-circuit-autosave')));
    await page.goto(origin + '/#/labs/circuit-sandbox');
    await page.locator('svg.cs-canvas').waitFor();
    await open();
    await send('Draw me a circuit');
    await page.getByText(/Which circuit/).waitFor();
    assert.equal(await saved(), null);
    await send('Draw a voltage divider with R1 = 1 kΩ and R2 = 2 kΩ and a 9 V battery');
    await page.getByText(/Drew Voltage divider/).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('g.cs-comp')].some(c =>
      c.textContent.includes('VM1') && /6\.0+\s*V/.test(c.textContent)));
    const original = await saved();
    assert.equal(original.components.length, 5);
    assert.equal(original.wires.length, 6);
    await send('Draw an RC high-pass filter with a 2 kΩ resistor and a 100 nF capacitor');
    await page.getByText(/Drew RC High-Pass Filter/).waitFor();
    const added = await saved();
    assert.deepEqual(added.components.slice(0, 5), original.components);
    assert.equal(added.components.length, 12);
    assert.equal(added.components.find(c => c.type === 'capacitor').params.capacitance, 1e-7);
    await send('Undo');
    await page.getByText(/Undid the last drawing/).waitFor();
    assert.deepEqual(await saved(), original);
    await send('Draw a voltage divider with R1 = -10 ohms');
    await page.getByText(/Use values with units/).waitFor();
    assert.deepEqual(await saved(), original);
    await page.goto(origin + '/#/labs/commworld');
    await page.getByText('OpenEE AI', {exact:true}).waitFor();
    await open();
    await send('Draw my current transmitter');
    await page.getByText(/Used the AM preset/).waitFor();
    const transmitter = await saved();
    assert.deepEqual(transmitter.components.slice(0,5), original.components);
    assert.equal(transmitter.components.find(c => c.params.label === 'Vc').params.frequency, 10000);
    await open();
    await page.getByRole('button',{name:'Undo',exact:true}).last().click();
    await page.getByText(/Undid the last drawing/).waitFor();
    assert.deepEqual(await saved(), original);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
