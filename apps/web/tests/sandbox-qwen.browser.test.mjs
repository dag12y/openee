import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = '/assets/sandbox-qwen-v2/';

test('Qwen stays opt-in and confined to Circuit Sandbox', {timeout:260000}, async () => {
  process.env.VITE_OPENEE_SANDBOX_QWEN_ROOT = root;
  const server = await createServer({server:{host:'127.0.0.1',port:0}});
  await server.listen();
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader']});
  try {
    const base = 'http://127.0.0.1:'+server.httpServer.address().port+'/#/labs/';
    const page = await browser.newPage({viewport:{width:1280,height:860}});
    const fetched = [], errors = [];
    page.on('request', req => {
      if (req.url().includes(root)) fetched.push(req.url().split('/').at(-1));
    });
    page.on('pageerror', e => errors.push(e.message));
    const open = async slug => {
      await page.goto(base+slug);
      await page.getByRole('button',{name:'OpenEE AI',exact:true}).click();
      await page.getByLabel('Simulation command',{exact:true}).waitFor();
    };
    const toggle = page.getByRole('checkbox',{name:/Experimental Qwen/});
    for (const other of ['commworld','conventional-am']) {
      await open(other);
      assert.equal(await toggle.count(),0);
      assert.deepEqual(fetched,[]);
    }
    const manifest = page.waitForResponse(r=>r.url().endsWith(root+'sandbox.json'));
    await open('circuit-sandbox');
    await manifest;
    await toggle.waitFor();
    assert.equal(await toggle.isChecked(),false);
    assert.deepEqual(fetched,['sandbox.json']);
    await toggle.check();
    assert.ok(!fetched.includes('sandbox.onnx'));
    const send = async command => {
      const messages = page.getByRole('region',{name:'Simulation commands'}).locator('[aria-live] p');
      const n = await messages.count();
      const input = page.getByLabel('Simulation command',{exact:true});
      await input.fill(command);
      await input.press('Enter');
      await messages.nth(n).waitFor({state:'attached',timeout:190000});
      return messages.first().innerText();
    };
    assert.match(await send('make me a full recitfier circuit'),/Drew Full-wave bridge rectifier/);
    await page.getByText(/Sandbox Qwen · WASM/).waitFor();
    const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('openee-circuit-autosave'))
      .components.filter(c=>c.type==='diode').length);
    assert.equal(await count(),4);
    assert.match(await send('add capacitor to smooth it'),/Added 100 µF across the load/);
    assert.equal(await count(),4);
    assert.match(await send('replace the voltmeter by oscilloscope'),/Replaced VM1 with Oscilloscope/);
    const doc = await page.evaluate(() => JSON.parse(localStorage.getItem('openee-circuit-autosave')));
    assert.ok(!doc.components.some(c=>c.type==='voltmeter'));
    const scope = doc.components.find(c=>c.type==='oscilloscope');
    assert.deepEqual(doc.wires.flatMap(w=>[w.from,w.to]).filter(e=>e.componentId===scope.id)
      .map(e=>e.pinId).sort(), ['ch1','gnd']);
    assert.match(await send('make it linear make it better'), /Suggested change/);
    assert.match(await send('apply it'), /Set C1/);
    assert.match(await send('draw me recitfifcation circuit'),/Drew Transformer & Rectifier LED Load/);
    await page.getByText(/Sandbox Qwen · WASM/).waitFor();
    assert.equal(await count(),5);
    assert.match(await send('draw me full rectification circuit'),/Drew Full-wave bridge rectifier/);
    await page.getByText(/Sandbox Qwen · WASM/).waitFor();
    assert.equal(await count(),9);
    assert.match(await send('Draw a half wave rectifier using four diodes'),/Unchanged/);
    assert.equal(await count(),9);
    assert.equal(fetched.filter(f=>f==='sandbox.onnx').length,1);
    await toggle.uncheck();
    assert.match(await send('Draw an RC low-pass filter'),/Drew RC Low-Pass/);
    await page.getByText(/Circuit AI · WASM/).waitFor();
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
    await server.close();
    delete process.env.VITE_OPENEE_SANDBOX_QWEN_ROOT;
  }
});
