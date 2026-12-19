# OpenEE AI in simulation labs

Open `#/labs/commworld`, select **OpenEE AI**, type an instruction and press Enter. Suggestions fill the input for review. The first FLAN command loads the pinned [model](https://huggingface.co/dag12yi/openee-ai/tree/6bce8a4a86323a2fefe58df9cca3f8d72ce86d3f) and the ONNX Web runtime. Commands and history stay in the tab. Cache Storage can retain the model and WASM across sessions. Offline use still requires access to the application shell and worker.

Try “set the carrier to 12 kHz, message frequency to 500 Hz and amplitude to 2 volts”, “switch to FM and increase the frequency deviation”, “tune the car radio to the transmitter”, “show me overmodulation”, “follow the car”, “show the coverage map”, “show me inside the receiver”, “reset the simulation” or “undo”.

## Drawing circuits

Open **OpenEE AI** and ask for a schematic. This opens Circuit Simulation or adds a drawing to an open canvas. Existing components and wires stay in place. New diagrams share the simulator’s ground. Use Undo to remove the last drawing. The editor uses its normal autosave, history, selection, export and ngspice simulation paths.

- “Draw a voltage divider with R1 = 1 kΩ and R2 = 2 kΩ and a 9 V battery.”
- “Draw an RC high-pass filter with a 2 kΩ resistor and a 100 nF capacitor.”
- “Draw a circuit with a 9 V battery and three resistors in parallel.”
- “Build a series RLC circuit with R = 40 Ω, L = 100 mH and C = 1 µF.”
- In CommWorld, “Draw my current transmitter” uses the corresponding analog preset and the active carrier and message frequencies. The preset approximates the transmitter. It cannot reproduce the 3D radio channel or propagation. Incompatible frequencies are rejected.

The drawing model recognizes 16 circuit families. Series and parallel resistor networks support two to six resistors. The voltmeter measures the last resistor. The two-resistor divider defaults to 9 V and 1 kΩ per resistor. RC low-pass, RC high-pass and series RLC accept component and AC source values. Inverting op-amp, rectifier, wireless AM radio, noise filter and the six analog schemes use existing example circuits. Arbitrary wiring and unsupported combinations are rejected. Ask “Draw me a circuit” to see examples.

Run `uv run --no-project --python 3.12 python tools/openee-ai/train_circuits.py` from the repository root to reproduce the small classifier on CPU. Training uses 130 labeled phrases with a bag-of-words softmax model including a rejection class. The 12,643-byte weights ship with the drawing worker. The classifier matched 17/17 held-out topology phrases. This small check only measures classification. It does not measure open-ended circuit design. The published FLAN model is unchanged.

The parser checks the complete topology description, supported components, values and units. The circuit builder creates the component graph or adapts a preset. The editor validates pin references and compiles the diagram before insertion. Run `node --test tests/drawing.test.mjs` in `apps/web` for the classifier and topology checks, and `npm run test:ai` for production browser verification.

## Other simulations

Open any lab and select **OpenEE AI** at the bottom left. The panel follows the current simulation and suggests commands for its enabled parameters. In Circuit Simulation, double-click a component to open its parameter editor first. The catalog and course map have no active simulation.

| Lab | Try |
| --- | --- |
| Conventional AM | Set the amplitude to 3 volts |
| FM/PM | Set the carrier amplitude to 2 volts and message amplitude to 1.5 V |
| DSB-SC | Increase carrier frequency by 1 kHz |
| Signals | Set amplitude to 1.25 and phase to -45 degrees |
| Fourier Series | Set harmonics to 17 |
| Circuit Simulation, resistor editor | Set resistance to 2 kohms |

Use the parameter name when several controls share a quantity. “Double it” uses the most recent single target. Sliders accept their existing increments. The panel rejects unsupported names, disabled controls, conflicting targets and values between slider steps. AM uses its numerical engine to validate the combined model, then notifies its existing Live or Manual workflow. Undo checks the active controls and their current values before restoring an edit. Navigating away disposes of the session.

The shared UI, worker and pinned release are in `apps/web/src/ai/`. The original model classifies shared quantities such as amplitude, carrier and message frequency, modulation index, deviation and noise. Exact names for new quantities such as resistance and harmonics use local rules. The model was not retrained for these additional labs. The CommWorld benchmark below applies only to CommWorld.

To register a bounded lab control, add `data-ai="carrier frequency" data-unit="Hz"` to its existing range or number input. Use the input's stored unit and supply min, max and step. The React labs and component editor use the same native input path as the Parameters drawer. The AM and Fourier workspaces have explicit bindings in `lab-controls.ts`. Use a dedicated `CommandTarget` for nonnumeric actions. CommWorld retains its own receiver, camera, preset and reset commands.

## CommWorld behavior

- `apps/web/src/ai/classifier.worker.ts` runs a generic classifier with `@huggingface/tokenizers` and `onnxruntime-web`. Vite prebundles worker imports in development to prevent a page reload on the first command. The production worker is lazy. WebGPU uses WASM for unsupported nodes, and CPU inference is available when GPU initialization or execution fails.
- `apps/web/src/modules/commworld/ai/` contains the CommWorld command session and numeric limits. Other labs can supply their own model URL, labels, validator and state transition without changing the worker.
- The worker returns one target and confidence per clause. No generated numbers or executable text cross the state boundary. Only a grounded target at confidence ≥0.5 with a fully consumed instruction can change the simulation. The controller rejects the entire batch on error or a stale snapshot. Requests are limited to 300 characters and six clauses, each at most 120 characters and 40 tokens.
- Relative commands move one slider step by default. “Increase by” adds an amount, “increase to” sets a destination, and double or halve multiplies the current value. Frequencies use Hz unless kHz is specified. Bare amplitude selects message amplitude. Percent volume and AM depth use fractions. A single preceding numeric target supplies “it”. Manual and external changes invalidate context and undo. The controller keeps at most ten prior snapshots and twenty messages.
- AM index, FM deviation, PM sensitivity, VSB ratio and SSB sideband imply their respective modes. Carrier changes preserve intentional detuning. Noise level changes enable AWGN. Independent interferers and digital modulation are unsupported. The eight existing experiment presets, reset and undo are standalone commands.
- `state.ts` publishes one parameter diff for a committed snapshot through the existing event and BroadcastChannel mechanisms. `experiments.ts` defines the shared transition for the manual and natural-language controls. `CommWorldView.tsx` still drives the original waveform, scene and audio engines.

## Reproduce

From the project root, with the Kaggle CLI configured, these commands generate data and submit a **new** private GPU job. Existing outputs can be downloaded without resubmitting.

```sh
cd tools/openee-ai
uv run --no-project test_dataset.py
uv run --no-project dataset.py artifacts/data
uv run --no-project submit.py
kaggle kernels status dagmyibabe/openee-ai-controller
kaggle kernels output dagmyibabe/openee-ai-controller -p artifacts --file-pattern '^controller/'
```

`submit.py` packages only `vocabulary.json`, `dataset.py`, `model.py` and `train.py`. Training uses the FLAN-T5-small encoder with masked mean pooling and a 59-class head. It selects the best validation epoch and writes an epoch checkpoint separately. For recovery attach a saved `openee-checkpoint.pt` as a private input to the next run. The script resumes from the completed epoch, provided Kaggle retained the output.

Use a local CPU environment for conversion. Keep source weights and all artifacts outside Git. The export preserves the tokenizer, ordered labels and config, and quantizes weights by output channel or embedding row. The ONNX graph accepts variable batch and sequence lengths.

```sh
uv venv --python 3.12
uv pip install torch==2.12.1 --index-url https://download.pytorch.org/whl/cpu
uv pip install transformers==4.53.3 onnx==1.18.0 onnxruntime==1.22.1 sentencepiece
mkdir -p artifacts/public
.venv/bin/python export.py artifacts/controller artifacts/public/openee-ai
```

For a locally exported model use the directory containing only the public asset folder. From `apps/web` run the following with the repository's web dependencies installed and Chromium available.

```sh
node --test tests/controller.test.mjs
VITE_OPENEE_LOCAL_MODEL=1 OPENEE_MODEL_DIR="$PWD/../../tools/openee-ai/artifacts/public" node tests/evaluate-ai.mjs /tmp/openee-browser.json
TEST_SOFTWARE_WEBGPU=1 node tests/evaluate-ai.mjs /tmp/openee-webgpu.json
npm run test:ai
```

The local override is restricted to development. Without it the evaluation uses the pinned Hub revision. The browser evaluation executes the real worker and store against `heldout.json`. The separate WebGPU smoke test uses Chromium's software adapter. The production browser tests exercise cross-lab parameter changes and check lazy loading, the published model, cache reuse, invalid inputs, undo, receiver audio, manual edits and responsive layout. Set `CHROMIUM_PATH` to override `/usr/bin/chromium`.

## Evidence and limitations

The generated training set contains 20,000 requests. Validation and test each have 1,200 requests. Prefix and suffix frames are split before generation, and normalized clauses cannot cross splits. Controls, operation words and inner sentence patterns are shared, so these scores describe constrained English commands. The classifier only selects a target. The deterministic validator owns units, direction, limits, contradictions and final rejection.

The selected weight-only int8 export reached 97.88% validation target accuracy compared with 96.36% for dynamic int8. Test target accuracy was 98.34% on 1,622 clauses, numeric field selection 100%, multi-target accuracy 95.14% and raw rejection recall 73.79%. The validator is essential. The real browser initially passed 25/26 supported requests and rejected 12/12 invalid or unsupported ones. Correcting overlapping preset matches brought the unchanged regression set to 26/26 supported, including 13 multi-instruction cases. These are small-sample results.

The published ONNX graph, tokenizer and labels total 38,350,031 bytes. The separately bundled WASM file is 28,747,738 bytes uncompressed. Detailed results and the Apache 2.0 model license are on the model repository. For a new release, review the allowlisted files and license, test private exports locally, verify public files byte-for-byte without credentials and update `release.ts` to the verified commit.
