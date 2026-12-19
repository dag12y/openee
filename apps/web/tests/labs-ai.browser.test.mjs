import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

test('OpenEE AI follows the active lab and drives native and React controls', { timeout: 240000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const trigger = page.getByRole('button', { name: 'OpenEE AI', exact: true });
    const input = page.getByLabel('Simulation command', {exact:true});
    const panel = page.getByRole('region', {name:'Simulation commands'});
    const open = async (slug, selector) => {
      await page.goto(origin + '/#/labs/' + slug);
      await page.locator(selector).first().waitFor({state:'attached'});
      await trigger.click();
      await input.waitFor();
      assert.equal(await panel.locator('[aria-live] p').count(), 0);
    };
    const send = async (command, expected) => {
      const count = await panel.locator('[aria-live] p').count();
      await input.fill(command);
      await input.press('Enter');
      await panel.locator('[aria-live] p').nth(count).waitFor({state:'attached',timeout:150000});
      assert.match(await panel.locator('[aria-live] p').first().innerText(), expected, command);
    };
    await open('conventional-am', '#carrierAmplitude');
    await send('Set the amplitude to 3 volts', /carrier amplitude to 3 V/);
    assert.equal(await page.locator('#carrierAmplitude').inputValue(), '3');
    assert.equal(await page.locator('main [aria-label="Carrier amplitude quick adjustment"]').inputValue(), '3');
    await page.getByText(/largest absolute value 4.5 at/).first().waitFor({state:'attached'});
    await send('Double it', /carrier amplitude to 6 V/);
    await send('Undo', /Undid/);
    assert.equal(await page.locator('#carrierAmplitude').inputValue(), '3');
    await send('Set the carrier to 1 kHz and message frequency to 250 Hz', /1000 Hz.*250 Hz/);
    await send('Set amplitude to 4 V and message frequency to 2 kHz', /Unchanged/);
    assert.equal(await page.locator('#carrierAmplitude').inputValue(), '3');
    assert.equal(await page.locator('#messageFrequencyHz').inputValue(), '250');
    await page.route('https://huggingface.co/**', route => route.abort());
    await open('fm-pm', '[data-ai="carrier amplitude"]');
    await send('Set amplitude to 2 V', /Which amplitude/);
    await send('Set the carrier amplitude to 2 volts and message amplitude to 1.5 V', /2 V.*1.5 V/);
    await send('Set FM deviation to 3 kHz', /3000 Hz/);
    assert.equal(await page.locator('main [data-ai="carrier amplitude"]').inputValue(), '2');
    assert.equal(await page.locator('main [data-ai="message amplitude"]').inputValue(), '1.5');
    await send('Set carrier amplitude to 2.1 V', /Unchanged/);
    await send('Undo', /Undid/);
    assert.equal(await page.locator('main [data-ai="frequency deviation"]').inputValue(), '2500');
    await open('dsb-sc', '[data-ai="carrier amplitude"]');
    await send('Change amplitude to 1.5 volts', /carrier amplitude to 1.5 V/);
    assert.equal(await page.locator('main [data-ai="carrier amplitude"]').inputValue(), '1.5');
    await open('signals', '[data-ai="amplitude"]');
    await send('Set amplitude to 1.25 and phase to -45 degrees', /1.25.*-45/);
    assert.equal(await page.locator('main [data-ai="phase offset"]').inputValue(), '-45');
    await open('fourier-series', '#s3-harmonics');
    await send('Set harmonics to 17', /harmonics to 17/);
    assert.equal(await page.locator('#s3-harmonics').inputValue(), '17');
    await open('circuit-sandbox?preset=rc-lowpass', 'g.cs-comp');
    await page.locator('g.cs-comp').filter({hasText:'R1'}).first().dblclick();
    const resistance = page.locator('main [data-ai="resistance"]');
    await resistance.waitFor();
    await send('Set resistance to 2 kohms', /resistance to 2000 Ω/);
    assert.equal(await resistance.inputValue(), '2000');
    await send('Undo', /Undid/);
    assert.equal(await resistance.inputValue(), '1000');
    await page.goto(origin + '/#/');
    await trigger.waitFor({state:'detached'});
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
