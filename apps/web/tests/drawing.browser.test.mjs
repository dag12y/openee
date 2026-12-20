import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview, createServer } from 'vite';

test('Draw actual editable circuits, preserve work, simulate and undo', {timeout:120000}, async () => {
  const server = await preview({preview:{host:'127.0.0.1',port:0}});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [], modelRequests = [];
    page.on('request', request => {
      if (/circuit-ai-v1|huggingface\.co/.test(request.url())) modelRequests.push(request.url());
    });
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
    assert.ok(modelRequests.length >= 1 && modelRequests.every(url => new URL(url).pathname.endsWith('/sandbox.json')));
    assert.match(modelRequests[0], /sandbox\.json$/);
    await send('Draw a voltage divider with R1 = 1 kΩ and R2 = 2 kΩ and a 9 V battery');
    await page.getByText(/Drew Voltage divider/).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('g.cs-comp')].some(c =>
      c.textContent.includes('VM1') && /6\.0+\s*V/.test(c.textContent)));
    const compactRequests = modelRequests.filter(url=>url.includes('/assets/circuit-ai-v1/'));
    assert.equal(compactRequests.length, 4);
    assert.ok(compactRequests.every(url=>url.startsWith(origin+'/assets/circuit-ai-v1/')));
    assert.ok(modelRequests.filter(url=>url.includes('huggingface.co')).every(url=>url.includes('sandbox.json')));
    // The CommWorld panel creates a separate worker and should use the cached assets.
    await page.route('**/circuit-ai-v1/*', route=>route.abort());
    await page.route('**/*.wasm', route=>route.abort());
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
    assert.equal(modelRequests.filter(url=>url.includes('/assets/circuit-ai-v1/')).length, 4);
    assert.ok(modelRequests.filter(url=>url.includes('huggingface.co')).every(url=>url.includes('sandbox.json')));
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

test('ngspice solves generated bridges, smoothing, edits and dividers', {timeout:120000}, async () => {
  const server = await preview({preview:{host:'127.0.0.1',port:0}});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    for (const [command,range] of [
      ['Build a full-wave bridge rectifier using four diodes.', [4.5,7.2]],
      ['draw me full wave rectification circuit', [4.5,7.2]],
      ['Draw a half-wave rectifier with a smoothing capacitor.', [6,10]],
      ['Can you design a 5 V LED circuit with a 330 ohm resistor?', [1.1,3.4]],
      // |H| = R / hypot(R, 2πfL) or 2πfL / hypot(R, 2πfL). Input is 10 V peak.
      ['I need an RL low-pass filter with a 10 mH inductor.', [6.8,7.3]],
      ['Draw an RL high-pass filter with 10 mH and 1 kHz.', [.40,.49]],
      ['Design a voltage divider that converts 12 V to 5 V.', [4.99,5.01]],
    ]) {
      const page = await browser.newPage({viewport:{width:1440,height:900}});
      await page.addInitScript(()=>{
        window.Worker = class extends Worker {
          constructor(...args) {
            super(...args);
            this.addEventListener('message', ({data})=>{
              if (data.type === 'snapshot' && data.snapshot?.voltmeters?.[0]?.connected)
                window.reading = data.snapshot.voltmeters[0].vTotalRms;
            });
          }
        };
      });
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/#/labs/circuit-sandbox');
      await page.locator('svg.cs-canvas').waitFor();
      await page.getByRole('button',{name:'OpenEE AI',exact:true}).click();
      const send = async (text,reply) => {
        const input = page.getByLabel('Simulation command',{exact:true});
        await input.fill(text);
        await input.press('Enter');
        await page.getByText(reply).first().waitFor();
      };
      await send(command,/Drew /);
      await page.getByText(/Circuit AI · WASM/).waitFor();
      await page.waitForFunction(()=>window.reading>0);
      const reading = await page.evaluate(()=>window.reading);
      assert.ok(reading>=range[0] && reading<=range[1],command+' measured '+reading);
      if(command.startsWith('Build')){
        await send('Replace R1 with a 10 kΩ resistor.',/Set R1 to 10000 Ω/);
        await send('Add a capacitor to reduce ripple.',/Added 100 µF/);
        await send('Add an oscilloscope across the load.',/Added an oscilloscope/);
        assert.equal(await page.locator('g.cs-comp').count(),10);
        await send('Undo',/Undid the last drawing/);
        assert.equal(await page.locator('g.cs-comp').count(),9);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve=>server.httpServer.close(resolve));
  }
});

test('Circuit AI recognizes the legacy families and all 18 supported connection sets in WASM', {timeout:60000}, async () => {
  const server = await (await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null}})).listen();
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
    const groups = await page.evaluate(async () => {
      const { parseDrawing } = await import('/src/ai/draw.ts');
      const { schematic } = await import('/src/ai/schematic.ts');
      const { compileCircuitToSpice } = await import('/src/circuit/netlist.ts');
      const worker = new Worker('/src/ai/drawing-model.worker.ts',{type:'module'});
      const commands = ['a simple RC low pass filter', 'a high-pass filter', 'a voltage divider',
        'three resistors in series', 'a circuit with a 9 V battery and four resistors in parallel',
        'a series RLC circuit','a rectifier with LED load','an inverting op amp','an AM radio',
        'a noise filter','an AM transmitter','a DSB-SC modulator','an SSB receiver','a VSB modulator',
        'an FM transmitter','a PM circuit'].map(t=>'Could you draw me '+t+'?');
      for (const circuit of ['single diode rectifier', 'full-wave bridge rectifier',
        'potential divider for 9 volts down to 3 volts','LED circuit','RL low-pass filter','RL high-pass filter']) {
        const options = ['', ' with an output scope'];
        if (/rectifier|divider/.test(circuit)) options.push(' with a smoothing capacitor',' with a capacitor to reduce ripple and an oscilloscope');
        for (const option of options) commands.push('I need a '+circuit+option);
      }
      commands.push('draw me full rectfification circuit', 'draw me full rectification circuit',
        'draw me recitfifcation circuit', 'draw me rectification circuit');
      const results = [];
      for (const command of commands) {
        const req = parseDrawing(command);
        const data = await new Promise((resolve,reject) => {
          worker.onerror = e => reject(new Error(e.message));
          worker.onmessage = e => {if (!e.data.status) resolve(e.data)};
          worker.postMessage({command:req.input,topic:req.topic});
        });
        if (!data.backend?.includes('WASM')) throw new Error(data.error || data.backend);
        try {
          const drawing = req.validate(data.predictions[0]);
          const doc = schematic(drawing);
          if (!compileCircuitToSpice(doc.components,doc.wires).canSimulate) throw new Error('invalid netlist');
          results.push(drawing.plan?.rows.join(',') ?? drawing.kind);
        } catch (e) {
          throw new Error(command+' '+JSON.stringify(data.predictions)+' '+e.message);
        }
      }
      worker.terminate();
      return results;
    });
    assert.equal(new Set(groups).size,34);
    for (const rows of groups.slice(-4, -2)) {
      assert.equal(rows.split(',').filter(row=>row.startsWith('diode ')).length, 4);
    }
    assert.deepEqual(groups.slice(-2), ['rectifier', 'rectifier']);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('ngspice compares isolated candidates, applies goals and preserves undo', {timeout:120000}, async () => {
  const server = await preview({preview:{host:'127.0.0.1',port:0}});
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    const open = async () => {
      const page = await browser.newPage();
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/#/labs/circuit-sandbox');
      await page.getByRole('button',{name:'OpenEE AI',exact:true}).click();
      const replies = page.locator('#openee-commands [aria-live] p');
      const input = page.getByLabel('Simulation command',{exact:true});
      const send = async command => {
        const n = await replies.count();
        await input.fill(command);
        await input.press('Enter');
        await replies.nth(n).waitFor({state:'attached'});
        return replies.first().innerText();
      };
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('openee-circuit-autosave')));
      return {page, send, saved};
    };
    const {page,send,saved} = await open();
    assert.match(await send('Analyze circuit'), /Draw a circuit first/);
    assert.match(await send('Draw a full wave rectifier'), /Drew Full-wave/);
    assert.match(await send('add capacitor to smooth it'), /Added 100/);
    assert.match(await send('replace the voltmeter by oscilloscope'), /Replaced VM1/);
    const original = await saved();
    const before = await send('Analyze circuit');
    const ripple = message => Number(message.match(/([\d.]+) V peak-to-peak ripple/)?.[1]);
    assert.ok(ripple(before) > 0, before);
    assert.match(await send('make it linear make it better'), /Suggested change/);
    assert.deepEqual(await saved(),original);
    assert.match(await send('apply it'), /Set C1/);
    assert.ok(ripple(await send('Analyze circuit')) < ripple(before));
    await send('undo');
    assert.deepEqual(await saved(),original);
    assert.match(await send('make it better'), /Set C1/);
    assert.ok(ripple(await send('Analyze circuit')) < ripple(before));
    await send('Suggest improvements');
    await send('Remove C1');
    assert.match(await send('apply it'), /Ask for a suggestion/);
    assert.match(await send('reduce ripple'), /Added .*µF/);
    await page.close();
    const divider = await open();
    await divider.send('Draw a voltage divider with R1 = 1 kΩ and R2 = 2 kΩ and a 9 V battery');
    const initial = await divider.saved();
    assert.match(await divider.send('make it better'), /What voltage/);
    assert.match(await divider.send('Set the output to 12 V'), /below the supply/);
    assert.deepEqual(await divider.saved(), initial);
    assert.match(await divider.send('Set the output to 3 V'), /Set R1/);
    assert.match(await divider.send('Analyze circuit'), /3 V DC/);
  } finally {
    await browser.close();
    await new Promise(resolve=>server.httpServer.close(resolve));
  }
});
