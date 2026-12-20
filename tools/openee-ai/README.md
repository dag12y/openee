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

The circuit encoder supports the original 16 drawing categories and six connection-based designs detailed below. Series and parallel resistor networks support two to six resistors. The voltmeter measures the last resistor. The two-resistor divider defaults to 9 V and 1 kΩ per resistor. RC low-pass, RC high-pass and series RLC accept component and AC source values. Inverting op-amp, rectifier, wireless AM radio, noise filter and the six analog schemes use existing example circuits. Arbitrary wiring and unsupported combinations are rejected. Ask “Draw me a circuit” to see examples.

Run `uv run --no-project --python 3.12 python tools/openee-ai/train_circuits.py` from the repository root to reproduce the offline fallback classifier on CPU. Training uses 130 labeled phrases with a bag-of-words softmax model including a rejection class. The 12,643-byte weights ship with the drawing worker for initialization failures. The classifier matched 17/17 held-out topology phrases. This small check only measures classification. It does not measure open-ended circuit design. The published FLAN model is unchanged.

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

The FLAN-T5-small checkpoint is unchanged. `ai/environment.ts` normalizes informal instructions such as “Make the radio louder and turn the static down” before classification. It also matches complete individual station and environment commands using the live station list and slider bounds. Try “Tune in to Community Radio”, “Set car speed to 1.5x”, “Point the antenna at 90 degrees”, “Add a barrier” or “Enable delayed echo”. These commands share the session’s undo and stale-state protection. Use a playback button to start audio.

- `apps/web/src/ai/classifier.worker.ts` runs a generic classifier with `@huggingface/tokenizers` and `onnxruntime-web`. Vite prebundles worker imports in development to prevent a page reload on the first command. The production worker is lazy. WebGPU uses WASM for unsupported nodes, and CPU inference is available when GPU initialization or execution fails.
- `apps/web/src/modules/commworld/ai/` contains the CommWorld command session and numeric limits. Other labs can supply their own model URL, labels, validator and state transition without changing the worker.
- The worker returns one target and confidence per clause. No generated numbers or executable text cross the state boundary. Only a grounded target at confidence ≥0.5 with a fully consumed instruction can change the simulation. The controller rejects the entire batch on error or a stale snapshot. Requests are limited to 300 characters and six clauses, each at most 120 characters and 40 tokens.
- Relative commands move one slider step by default. “Increase by” adds an amount, “increase to” sets a destination, and double or halve multiplies the current value. Frequencies use Hz unless kHz is specified. Bare amplitude selects message amplitude. Percent volume and AM depth use fractions. A single preceding numeric target supplies “it”. Manual and external changes invalidate context and undo. The controller keeps at most ten prior snapshots and twenty messages.
- AM index, FM deviation, PM sensitivity, VSB ratio and SSB sideband imply their respective modes. Carrier changes preserve intentional detuning. Noise level changes enable AWGN. The four city stations can compete with the studio. Digital modulation is unsupported. The eight existing experiment presets, reset and undo are standalone commands.
- `state.ts` publishes one parameter diff for a committed snapshot through the existing event and BroadcastChannel mechanisms. `experiments.ts` defines the shared transition for the manual and natural-language controls. `CommWorldView.tsx` coordinates the waveform, scene and live receiver.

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

## Circuit AI v1

### Offline baseline

Run `node tools/openee-ai/train-graphs.mjs` from the repository root with the existing web dependencies installed. Seed 41 generates 50,000 unique synthetic prompts in the ignored file `tools/openee-ai/artifacts/graph-examples.jsonl`. Every plan is checked against catalogue pins, ground and SPICE netlist compilation. The trainer fits one integer perceptron per component and net row on 45,000 prompts. It checks 5,000 held-out prompts before writing `graph-weights.json`. All 5,000 passed the row checks on the local run. The splits share grammar, topology and normalized phrases. This score measures synthetic consistency and provides no estimate for unrestricted English. Only the representative browser cases run ngspice.

The baseline perceptrons handle half-wave, bridge and divider graphs if the primary encoder cannot initialize. The panel indicates basic offline mode. Low confidence, rejected requests or invalid model outputs never trigger a fallback retry.

### Training and browser release

The private Kaggle run `dagmyibabe/openee-circuit-bert` fine-tuned the entire [Google BERT miniature encoder](https://huggingface.co/google/bert_uncased_L-2_H-128_A-2/tree/30b0a37ccaaa32f332884b96992754e246e48c5f) on a Tesla T4. This two-layer encoder was selected for a compact local download. It predicts 26 mutually exclusive intents and 16 independent component and net rows. The 18 allowed row combinations cover half-wave and bridge rectifiers, target voltage dividers, RL high-pass and low-pass filters and an LED indicator. A scope is optional on all six. The rectifiers and divider also support a shunt capacitor. This is constrained graph prediction. It cannot invent arbitrary topologies.

`circuit_data.py` uses seed 7539, existing topic phrases, additional wording, typos, negations and invalid combinations. Training uses 50,000 distinct normalized prompts including 26,879 graph prompts. Validation and test have 2,500 each. Prefix frames are held out and normalized prompts are deduplicated across splits. Vocabulary, circuit types and connection sets overlap. Numeric quantities are masked during training. Some prompts describe an intent with invalid units. The browser parser checks values separately. These are synthetic language examples, separate from the baseline graph corpus.

`submit_circuit.py` assembles the generator, `circuit_encoder.py` and `train_circuit_encoder.py` into a private script. It uploads no user circuits or recordings. The model combines the first token and a masked mean. The loss combines cross-entropy for the intent with three times binary cross-entropy on row presence. Epoch 2 of 5 had the best joint validation score (99.44%). The original and weight-only int8 ONNX models each matched intent and all rows on 2,478 of 2,500 held-out prompts (99.12%). Both recovered the exact connection set for all 1,150 graph examples. The 22 errors involved AM, FM, radio and basic divider prompts. These numbers measure raw predictions on this generator. They do not measure arbitrary English, numerical design accuracy or ngspice success.

`public/assets/circuit-ai-v1/` contains the 4,617,366-byte ONNX file, tokenizer, configuration, schema, Apache 2.0 license, provenance and training and evaluation reports. The four inference files total 5,330,593 bytes plus the shared WASM runtime. In the recorded 100-call CPU benchmark, the compressed graph took 3.155 ms per call versus 0.546 ms for floating point. Compression trades CPU time for a smaller download. Browser timings vary. A new release needs a new directory name to avoid serving stale cached weights.

`CommandPanel.tsx`, `commands.ts`, `classifier.worker.ts` and `inference.ts` share on-demand loading, cancellation, progress, confidence and runtime checks across the two workers. Circuit commands use CPU WASM with a maximum of 48 tokens. Model output must match the parsed family at confidence ≥0.6. Generated nets must match the complete validated pin list. Edits check that the canvas and selection still match before applying. Quantities are supplied by the parser alone.

From `tools/openee-ai`, the first two commands below are only needed to start and check a new GPU job. Download an existing checkpoint with the third command. The export uses the CPU environment above with PyTorch 2.16.0+cpu, Transformers 4.53.3, ONNX 1.18.0 and ONNX Runtime 1.22.1. The existing Transformers installation supplies safetensors. `quantize.py` is shared by the simulation and circuit exporters. No additional browser dependency is needed.

```sh
python submit_circuit.py
kaggle kernels status dagmyibabe/openee-circuit-bert
kaggle kernels output dagmyibabe/openee-circuit-bert -p artifacts/circuit-job -o
OMP_NUM_THREADS=3 .venv/bin/python export_circuit.py artifacts/circuit-job/circuit-encoder artifacts/circuit-eval
python -m unittest test_circuit_data test_dataset
```

`test_circuit_data.py` checks the shipped schema and file size, split boundaries and row combinations. Chromium tests run all 18 connection sets and the 16 earlier categories through WASM and netlist compilation. Six representative designs run through ngspice. The training corpus has no per-example solver guarantee.

### Circuit commands

Try these commands in Circuit Simulation.

- Draw a half-wave rectifier with a smoothing capacitor.
- Build a full-wave bridge rectifier using four diodes.
- Design a voltage divider that converts 12 V to 5 V.
- Draw a bridge rectifier with 12 V and 60 Hz and 2 kΩ load and 220 µF capacitor and a scope.
- Replace R1 with a 10 kΩ resistor.
- Add an oscilloscope across the load.
- Add a capacitor to reduce ripple.
- I need an RL high-pass filter with a 10 mH inductor and a 1 kΩ resistor.
- Build a 5 V LED circuit with a 330 ohm resistor.
- Design an RC low-pass filter with a cutoff of 1 kHz and a 2 kΩ resistor.
- Change C1 to 220 nF.
- Put a scope across R2.

For an RC cutoff request, C = 1 / (2π R f) with a default resistance of 1 kΩ. The RL filters default to 10 mH, 1 kΩ and a 10 V peak, 1 kHz source. Output is taken across R for low-pass and L for high-pass. The red LED defaults to 5 V and 330 Ω. Component values are simulator inputs. No real-world power or thermal ratings are inferred.

The default rectifier uses 10 V peak at 50 Hz and a 1 kΩ load. The default smoothing capacitor is 100 µF. The divider assumes negligible external load and computes the upper resistance as R_lower × (Vin / Vout − 1). The lower arm defaults to 1 kΩ. A 12 V to 5 V request therefore uses 1.4 kΩ over 1 kΩ. Real loads change this ratio. Select one resistor for parallel additions when several exist. The scope measures channel 1 relative to the other end of the selected resistor. Edits use the same undo history and solver as manual edits.

Under `apps/web/src/ai`, `circuit-plan.ts` defines the grammar, numerical limits and row checks. `draw.ts` routes requests, `drawing-model.worker.ts` computes predictions and `schematic.ts` calls the layout in `circuit-graph.ts`. That file also builds edits on a copy. `lab-session.ts` and `circuit-bridge.ts` pass edit requests to `circuit/CircuitSandbox.tsx` for validation, undo and simulation. The web tests `drawing.test.mjs` and `drawing.browser.test.mjs` check circuit topology, invalid input, edit isolation and representative ngspice voltages.

## Experimental Qwen for Circuit Sandbox

Open `#/labs/circuit-sandbox`, choose **OpenEE AI**, then select **Experimental Qwen**. This choice lasts until the panel unmounts. Only the Circuit Sandbox mount in `src/ai/mount.tsx` enables the option. A small manifest check runs when that panel opens. The first drawing or circuit edit after opting in downloads the larger worker's model files from the pinned public Hugging Face revision. Deselecting Qwen releases its worker. CommWorld, other labs and simulation parameter adjustments do not use it.

Explicit wiring edits run directly in the local circuit editor, with either model selected. Use a label or select one matching component if there are several. For example, “replace the voltmeter by oscilloscope” maps positive to CH1 and negative to the scope reference. A wired second channel blocks conversion. “Add a frequency meter across R1”, “put a 330 ohm resistor in series with R1” and “remove C1” edit the current document. The editor checks the resulting netlist before committing one undoable change. Series insertion uses the first terminal. Removing a part preserves other wires joined at each pin and leaves its two nets separate.

The pilot adapts [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/tree/7ae557604adf67be50417f59c2c2f167def9a775) for short structured answers. The interface asks for an intent followed by component connections. For the six new graph families, the worker proposes the exact rows from the validated design and Qwen checks them in one causal pass. This speculative check took about 4.8 seconds after model initialization on the test PC. Other circuit requests use greedy generation, which can be slower. The existing editor still checks the intent, complete connections, value ranges and active document. The model can misunderstand informal instructions. No generated code runs. Its first-token probability is an initial confidence check.

The new worker uses existing ONNX Runtime Web and tokenizer dependencies. The model uses 24 layers of grouped-query attention with a key and value cache. It accepts at most 176 input tokens including the system instruction and generates at most 80 tokens. Browser memory consumption exceeds the download size. On low-memory devices use the compact model. `inference.ts` retains its 100 MB limit for all ordinary assets. The Qwen graph alone has an explicit 300 MB limit.

### Reproduction

Run the following from `tools/openee-ai`. The submission command starts a private job and consumes Kaggle GPU quota. Existing results can be downloaded without another training run. The submission script specifies the original author's Kaggle account. Change its job ID and title for another account. The job uses PEFT 0.16.0 for LoRA in the remote Python environment only. It installs no additional app dependencies.

```sh
python -m unittest test_qwen test_circuit_data test_dataset
python submit_qwen.py
kaggle kernels status dagmyibabe/openee-sandbox-qwen
kaggle kernels output dagmyibabe/openee-sandbox-qwen -p artifacts/qwen-v2 -o
hf download Qwen/Qwen2.5-0.5B-Instruct config.json generation_config.json tokenizer.json tokenizer_config.json LICENSE model.safetensors --revision 7ae557604adf67be50417f59c2c2f167def9a775 --local-dir artifacts/qwen-base
OMP_NUM_THREADS=3 .venv/bin/python export_qwen.py artifacts/qwen-base artifacts/qwen-v2/sandbox-qwen artifacts/qwen-web-v2
.venv/bin/python evaluate_qwen.py artifacts/qwen-v2/sandbox-qwen artifacts/qwen-web-v2
```

`qwen_data.py` builds the pilot from the unmasked text in `circuit_data.py` plus additional examples. `test_qwen.py` checks split isolation and output vocabulary. `train_qwen.py` simulates the browser's signed four-bit rounding in groups of 64 weights on a frozen base. The GPU uses expanded FP16 tensors for multiplication. Rank-16 adapters modify the attention projections. Cross-entropy excludes the instructions and padding. `export_qwen.py` stores the int4 weights in ONNX MatMulNBits blocks. The input embedding and output projection share the same packed bytes. The adapter updates remain separate FP32 matrix products so merging and rounding cannot erase them.

`evaluate_qwen.py` scores raw outputs before editor validation. On the 36 development cases, the compact encoder scored 19/36 complete matches, the Kaggle adapter scored 30/36, and the CPU ONNX export scored 29/36. On a separately written 36-case set, those scores were 26/36, 31/36 and 30/36. The exported Qwen model got all 12 independent graph prompts right. The synthetic set shares patterns with training, so its high scores are a consistency check only. Handwritten sets are small and do not represent general English. These measurements cover intent and connection rows, not engineering values or solver accuracy. The browser test exercises two full-wave phrasings and a misspelling through the panel, verifies that a wrong rectifier is rejected without changing the circuit, and confirms Qwen sends no requests from other labs. Use ngspice tests for numerical behavior.

The public model repository is [dag12yi/openee-circuit-qwen](https://huggingface.co/dag12yi/openee-circuit-qwen). `sandbox-qwen-release.ts` pins the browser to an immutable repository revision so cached model files cannot silently change. The browser test points Vite at the ignored local export, exercising download and inference without retransferring 294 MB during each test. When publishing new weights, upload the ONNX graph, tokenizer files, manifest and license notices together, then update the revision in the release module and test. From `apps/web` run `npm run build` and `node --test tests/sandbox-qwen.browser.test.mjs`.

### Circuit analysis and improvement

Circuit Sandbox offers **Analyze circuit** and **Suggest improvements** with either model. Goal phrases are matched locally in `circuit-goals.ts`. Qwen still handles supported drawing requests. The analysis worker uses the current schematic and ngspice, independent of model output. It never sends the circuit to a server. A suggestion is tied to the current editor revision. Click Apply or say “apply it” before another command. Changing the selection or circuit invalidates that suggestion. Cancel terminates the analysis worker. Undo restores a committed change.

- “Make it better” or “reduce ripple” on one half-wave or full-wave bridge rectifier optimizes output ripple. “Make it linear make it better” offers a suggestion because reducing ripple cannot make a rectifier linear. The supported circuit has one AC source, a grounded resistive load and at most one capacitor across it. The worker checks diode directions and actual nets. It tries up to three larger standard capacitor values from 100 to 2200 µF and stops at a 50% ripple reduction. It keeps a candidate only if ripple improves by at least 2% over the previous best and mean output remains at least 98% of baseline. This does not optimize startup current or verify device ratings.
- Mean voltage and peak-to-peak ripple use 256 equally spaced interpolated samples over the last source period. Two consecutive cycles must agree within the larger of 2 mV or 5% of peak-to-peak ripple. An incomplete or unsettled solve blocks edits.
- “Set the output to 3 V” on a grounded DC divider estimates the upper resistor from the measured loaded ratio and supply, then requires ngspice to confirm a smaller absolute voltage error. A vague request asks for a target.
- Other circuits can report wiring diagnostics or the sampled voltage range at scope CH1 or a connected voltmeter. They are not automatically rewired. Analysis does not diagnose arbitrary noise sources or synthesize arbitrary circuits.
