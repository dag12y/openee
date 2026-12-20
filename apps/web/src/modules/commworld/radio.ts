import { LAB_SAMPLE_RATE as fs } from '../modulab/dsp/types';
import { stations, type Reception } from './broadcast';

const tau = 2 * Math.PI;

export const frameSize = 1024;
export function newFrame(size = frameSize) {
  const track = () => new Float32Array(size);
  return {
    message: track(),
    carrier: track(),
    modulated: track(),
    txAmplified: track(),
    received: track(),
    filtered: track(),
    demodulated: track(),
    recovered: track(),
    envelope: track(),
  };
}
export type RadioFrame = ReturnType<typeof newFrame>;

// Windowed Hilbert response above the vestigial cutoff. Both sidebands
// remain below that frequency. The real path has the same group delay.
export const delay = 255;
function quadratureFilter(cutoff: number, rate: number) {
  return Float64Array.from({ length: delay * 2 + 1 }, (_, i) => {
    const k = i - delay;
    const w = 0.5 * (1 + Math.cos((Math.PI * k) / delay));
    return k ? (w * (Math.cos((tau * cutoff * k) / rate) - (-1) ** k)) / (Math.PI * k) : 0;
  });
}
const notes = [262, 330, 392, 523, 494, 392, 330, 294, 220, 262, 330, 440, 392, 330, 294, 196];

function program(index: number, n: number, voices: Uint8Array[]) {
  if (index === 1) {
    const beat = n / (fs * 0.25);
    const t = beat % 1;
    const a = tau * notes[Math.floor(beat) % notes.length]! * t * 0.25;
    return Math.min(1, 40 * t) * (1 - t) * (0.6 * Math.sin(a) + 0.3 * Math.sin(a / 2));
  }
  const data = voices[index === 0 ? 0 : index - 1];
  if (!data?.length) return 0;
  const i = (n >>> 2) % data.length;
  return (data[i]! + ((data[(i + 1) % data.length]! - data[i]!) * (n % 4)) / 4 - 128) / 128;
}

/** Continuous complex-envelope radio. All phases, delay lines, PRNG and detector
 * state survive render quanta, tuning changes and moving-receiver updates. */
export class RadioStream {
  cursor = 0;
  private seed = 4091;
  private history = new Float32Array(512);
  private cutoff = -1;
  private coefficients: Float64Array = new Float64Array(0);
  private drift = 0;
  private unwrapped = 0;
  private echoI = new Float32Array(64);
  private echoQ = new Float32Array(64);
  private phase = 0;
  private lo = 0;
  private fm = 0;
  private lastAngle = 0;
  private dc = 0;
  private filtered = 0;
  private smooth = 0;
  private gain = 0;
  private noise = 0;
  private volume = 0;
  private rivalGains = new Float64Array(stations.length);

  constructor(
    public settings: Reception,
    public source: Float32Array,
    public voices: Uint8Array[] = [],
    private rate = fs,
  ) {}

  private uniform() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return (this.seed + 0.5) / 4294967296;
  }

  render(out: Float32Array, frame?: RadioFrame, offset = 0) {
    const step = tau / this.rate;
    const { link, params: p, rivals, reflections } = this.settings;
    const cutoff = p.scheme === 'VSB' ? p.vestigeRatio * p.fmHz : 0;
    if (this.cutoff !== cutoff && (p.scheme === 'SSB' || p.scheme === 'VSB')) {
      this.cutoff = cutoff;
      this.coefficients = quadratureFilter(cutoff, this.rate);
    }
    const sigma = p.awgnEnabled ? 10 ** ((link.noiseFloorDbm - 12) / 20) / Math.SQRT2 : 0;
    const tx = Math.sqrt(p.txPowerW / 20);
    const phaseError = (p.localPhaseErrorDeg * Math.PI) / 180;
    for (let j = 0; j < out.length; j++) {
      const n = this.cursor++;
      this.history[n & 511] = (this.source[n % this.source.length] ?? 0) / 0.9;
      const m = this.history[(n - delay) & 511]!;
      let i = m * p.AmV,
        q = 0;
      switch (p.scheme) {
        case 'AM':
          i = 1 + p.mu * m;
          break;
        case 'SSB':
        case 'VSB':
          for (let k = 0; k <= delay * 2; k += cutoff ? 1 : 2) {
            q += this.coefficients[k]! * this.history[(n - k) & 511]!;
          }
          q *= p.AmV * (p.scheme === 'VSB' || p.ssbSideband === 'USB' ? 1 : -1);
          break;
        case 'FM':
        case 'PM': {
          if (p.scheme === 'FM') this.fm = (this.fm + step * p.deltaFHz * m) % tau;
          const a = p.scheme === 'FM' ? this.fm : p.kpRadPerV * i;
          i = Math.cos(a);
          q = Math.sin(a);
        }
      }
      const cos = Math.cos(this.phase),
        sin = Math.sin(this.phase);
      const rf = p.AcV * (i * cos - q * sin);
      // A single delayed reflection, scaled for the classroom model.
      const echo = reflections ? link.multipathStrength : 0;
      const h = n & 63;
      this.drift = (this.drift + this.settings.dopplerHz * step) % tau;
      const ci = i + echo * this.echoI[h]!,
        cq = q + echo * this.echoQ[h]!;
      const ri = (ci * Math.cos(this.drift) - cq * Math.sin(this.drift)) * link.alpha;
      const rq = (cq * Math.cos(this.drift) + ci * Math.sin(this.drift)) * link.alpha;
      this.echoI[h] = i;
      this.echoQ[h] = q;
      this.gain += 0.006 * (link.detuneFactor - this.gain);
      this.noise += 0.006 * (sigma - this.noise);
      this.volume += 0.006 * (p.rxVolume - this.volume);
      const radius = this.noise * Math.sqrt(-2 * Math.log(this.uniform()));
      const angle = tau * this.uniform();
      const ni = radius * Math.cos(angle),
        nq = radius * Math.sin(angle);
      let raw = (ri + ni) * cos - (rq + nq) * sin;
      let a = ri * this.gain + ni,
        b = rq * this.gain + nq;
      for (let k = 0; k < rivals.length; k++) {
        const r = rivals[k]!;
        const phi = step * stations[k]!.hz * n - this.phase;
        const sample = (1 + 0.85 * program(k, n, this.voices)) * r.alpha;
        const x = sample * Math.cos(phi),
          y = sample * Math.sin(phi);
        raw += x * cos - y * sin;
        const g = (this.rivalGains[k]! += 0.006 * (r.detuneFactor - this.rivalGains[k]!));
        a += x * g;
        b += y * g;
      }

      const theta = (p.fcHz === p.rxTuningFreqHz ? 0 : this.phase - this.lo) - phaseError;
      let detected = a * Math.cos(theta) - b * Math.sin(theta);
      if (p.scheme === 'AM') detected = Math.hypot(a, b);
      if (p.scheme === 'FM' || p.scheme === 'PM') {
        const phase = Math.atan2(b, a) + theta;
        const delta = phase - this.lastAngle;
        this.lastAngle = phase;
        const increment = Math.atan2(Math.sin(delta), Math.cos(delta));
        // Leaky integration unwraps PM excursions above π without indefinite DC drift.
        this.unwrapped = 0.999 * this.unwrapped + increment;
        detected = p.scheme === 'PM' ? this.unwrapped / p.kpRadPerV : increment / (step * p.deltaFHz);
      }
      this.dc += 0.006 * (detected - this.dc);
      this.filtered += 0.42 * (detected - this.dc - this.filtered);
      this.smooth += 0.42 * (this.filtered - this.smooth);
      out[j] = this.volume * Math.tanh(1.6 * this.smooth);
      if (frame) {
        const k = offset + j;
        frame.message[k] = m * p.AmV;
        frame.envelope[k] = p.AcV * i;
        frame.carrier[k] = p.AcV * cos;
        frame.modulated[k] = rf;
        frame.txAmplified[k] = rf * tx;
        frame.received[k] = raw * p.AcV;
        frame.filtered[k] = (a * cos - b * sin) * p.AcV;
        frame.demodulated[k] = this.smooth;
        frame.recovered[k] = out[j]!;
      }
      this.phase = (this.phase + p.fcHz * step) % tau;
      this.lo = (this.lo + p.rxTuningFreqHz * step) % tau;
    }
  }
}
