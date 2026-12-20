import { frameSize, newFrame, RadioStream } from './radio';
import type { Reception } from './broadcast';

declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void;

class ReceiverProcessor extends AudioWorkletProcessor {
  private radio?: RadioStream;
  private frame = newFrame();
  private index = 0;
  private revision = 0;

  constructor() {
    super();
    this.port.onmessage = ({
      data,
    }: MessageEvent<{
      settings: Reception;
      source?: Float32Array;
      voices?: Uint8Array[];
      revision: number;
    }>) => {
      if (!this.radio && data.source) this.radio = new RadioStream(data.settings, data.source);
      if (!this.radio) return;
      if (data.source) this.radio.source = data.source;
      if (data.voices) this.radio.voices = data.voices;
      this.radio.settings = data.settings;
      this.revision = data.revision;
      this.index = 0;
    };
  }

  process(_: unknown, outputs: Float32Array[][]) {
    const out = outputs[0]?.[0];
    if (out && this.radio) {
      this.radio.render(out, this.index >= 0 ? this.frame : undefined, this.index);
      this.index += out.length;
      if (this.index >= frameSize) {
        this.port.postMessage({ revision: this.revision, frame: this.frame });
        this.index = -4096;
      }
    }
    return true;
  }
}
registerProcessor('commworld-radio', ReceiverProcessor);
