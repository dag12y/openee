import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const exported = existsSync(new URL('../../../dist/assets/sandbox-qwen-v2/sandbox.onnx', import.meta.url));

test('Qwen stays opt-in and confined to Circuit Sandbox', {timeout:260000}, async () => {
  const server = await preview({preview:{host:'127.0.0.1',port:0}});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader']});
  try {
    const base = 'http://127.0.0.1:'+server.httpServer.address().port+'/#/labs/';
    const page = await browser.newPage({viewport:{width:1280,height:860}});
    const fetched = [], errors = [];
    page.on('request', req => {
      if (req.url().includes('/assets/sandbox-qwen-v2/')) fetched.push(req.url().split('/').at(-1));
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
    const manifest = page.waitForResponse(r=>r.url().endsWith('/sandbox-qwen-v2/sandbox.json'));
    await open('circuit-sandbox');
    await manifest;
    if (!exported) {
      assert.equal(await toggle.count(),0);
      return;
    }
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
    assert.match(await send('Draw me full wave rectification circuit'),/Drew Full-wave bridge rectifier/);
    await page.getByText(/Sandbox Qwen · WASM/).waitFor();
    const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('openee-circuit-autosave'))
      .components.filter(c=>c.type==='diode').length);
    assert.equal(await count(),4);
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
    await new Promise(resolve=>server.httpServer.close(resolve));
  }
});
