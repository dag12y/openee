# CommWorld live radio

## Try the lab

Run `npm run dev` and open `http://localhost:3000/#/labs/commworld` in a browser with WebGL2 and AudioWorklet support. Audio requires localhost or HTTPS and a playback gesture.

1. In **Receivers**, select **Car** and **Play Car Audio**. Move the dial and change TX power while listening. The receiver loops the current source. **Play Original** plays one unprocessed clip.
2. In **Stations**, listen to any of the four city stations. Each preset selects AM and tunes the receiver. The editable studio continues transmitting. Use the dial, selectivity and competing transmitter power controls to compare adjacent channels. Switch off city stations for single-transmitter experiments.
3. In **Environment**, move the studio tower or the Park receiver. Try a directional antenna, move a barrier across the path or stop the car. The delayed echo affects the receiver. The Layers menu controls the illustrative rays independently.
4. Open **Monitor** to compare received spectra, studio SNR history, link losses and Doppler. History accumulates while that tab is visible. A preview uses a deterministic window of the same DSP chain. Live frames come from the playing worklet.
5. Choose **Journey** or **X-Ray** to inspect a stage. Drawing a circuit opens the corresponding modulation preset in the sandbox and appends it to any existing work. The diagram represents the selected modulation scheme. Individual antenna patterns, terrain and noise histories are outside the circuit model.
6. Pick a **Challenge**, try a solution in the other tabs, and return to check the outcome. Ask OpenEE AI “Why is the car radio noisy?”, “Which station is interfering?” or “Show me why AM overmodulation happens.” These bounded explanations use the measurements at question time. The demonstration is undoable.
7. Try “Tune in to City Radio”, “Set car speed to 2x”, “Point the antenna at 90 degrees” and “Turn on delayed echo” individually. The station command selects AM and changes the dial. Select **Listen live** to start audio. “Make the radio louder and turn the static down” changes two controls at once. Use Undo to revert both.

## Engineering conventions and limitations

The town is a scaled teaching model. One position unit corresponds to 10 displayed metres. The studio defaults to 40 W at 10 kHz. University, City, News and Community transmit at 6, 9, 12 and 14 kHz with independent positions and a common power control. The map and headline SNR always refer to the studio. Other stations show their own post-tuner power. The carrier frequencies and noise floor are pedagogical values.

- For scene distance d with a floor of 4 units, path loss in dB is 30 + 22.5 log10(d / 10) + 0.00018 (fc − 6000), with fc in Hz. A 22-segment path samples terrain and buildings. Building loss is capped at 18 dB, terrain loss at 24 dB. Barriers and buildings use simplified boxes. The antenna field pattern is 0.1 + 0.45 (1 + cos θ), where θ is relative to boresight. The isotropic option has unity gain.
- Antenna power in dBm equals 10 log10(1000 P_W) minus path, obstruction and pattern losses. Convert to normalized field amplitude with 10^((P_dBm − 12) / 20). Tuner gain is max(0.0001, 1 / √(1 + (Δf/B)^4)). B is the half-power offset in Hz. It equals max(1200, 1.8 fm + FM deviation when applicable) × (1 + 2/9) / (2 × selectivity). The radio applies one gain per station, approximating a channel filter. Tuning loss enters the reported power once.
- The reference noise floor is −22 dBm plus 95 times the noise control when AWGN is enabled. With injection off, SNR still uses the reference floor. SINR adds noise and interfering carrier powers in linear units. These are nominal link estimates. Modulation, instantaneous program levels, echo and detector distortion affect measured audio separately.
- The 44.1 kHz complex-envelope engine uses normalized AM depth, suppressed-carrier mixing, a 511-tap windowed Hilbert filter for SSB and VSB, integrated FM phase and direct PM phase. PM recovery integrates wrapped phase differences with leakage. A single optional 64-sample echo exaggerates delay for teaching. First-order Doppler is −fc × radial velocity / 299792458. At the scaled frequencies it is typically millihertz. The scene animation is accelerated.
- The modulation panel gives single-tone bandwidth estimates, including Carson estimates for angle modulation. Broadband recordings can exceed those estimates. The sampled RF view can fold near DC or Nyquist. Receiver processing uses complex envelopes. Spectra use 1,024 samples (23.22 ms), Hann coherent gain correction and one-sided peak amplitude in dB relative to 1 V. They are amplitude spectra, not spectral densities. Correlation is signed, with no tuning penalty applied after measurement.
- Rendering preserves oscillator, filter, delay and seeded noise state across blocks. Revision checks reject earlier frames after control changes. The volume control follows a smooth gain and soft limiter. Closing playback disconnects the processor and closes its context.

## Implementation and verification

Changes under `apps/web/src/modules/commworld` are grouped by responsibility.

| Files | Responsibility |
| --- | --- |
| `state.ts`, `terrain.ts`, `broadcast.ts` | Environment defaults, cross-window input checks, field strength, selectivity, Doppler and mixing inputs |
| `radio.ts`, `receiver.worklet.ts`, `signalEngine.ts`, `useRadio.ts` | Continuous signal processing, audio thread, FFT and metrics, microphone completion, playback and cleanup |
| `programs/0.pcm`, `1.pcm`, `2.pcm` | Original synthetic university, news and community announcements in unsigned mono 11,025 Hz PCM. Generated offline using meSpeak 2.0.2 and FFmpeg. City music is synthesized in the radio engine. |
| `CommWorldScene.ts`, `WorldMinimap.tsx` | Tower, masts, obstacles, antenna pattern, portable receiver, car and coverage |
| `RadioPanels.tsx`, `CommWorldView.tsx` | Dock, history, inspector plots, circuit links and synchronized controls |
| `lessons.ts`, `ai/controller.ts`, `ai/environment.ts` | Scoring, hints, measurement-based explanations, demonstrations and grounded commands |

The web package test script includes `radio.test.mjs` and `radio.browser.test.mjs`. From `apps/web`, run the following commands.

```sh
npm run build
node --test tests/controller.test.mjs tests/radio.test.mjs tests/drawing.test.mjs
node --test tests/radio.browser.test.mjs tests/commworld.browser.test.mjs tests/drawing.browser.test.mjs tests/labs-ai.browser.test.mjs
OPENEE_DEV=1 node tests/radio.browser.test.mjs
```

The tests exercise 3.0103 dB per power doubling, half-power tuning, independent 10 kHz AM carrier and 9/11 kHz sideband projections, six clean-tone detectors, block continuity, linear interference, obstacle placement, Doppler sign, input bounds and five challenge solutions. The Chromium test checks a single worklet through retuning, muting, receiver changes and FM selection. Headless tests cannot assess subjective sound quality. Cross-browser performance and independent engineering review remain open.
