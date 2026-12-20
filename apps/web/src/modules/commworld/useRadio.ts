import { useEffect, useMemo, useRef, useState } from 'react';
import workletUrl from './receiver.worklet.ts?worker&url';
import { LAB_SAMPLE_RATE } from '../modulab/dsp/types';
import { buildBasebandAudio, describeFrame, previewFrame } from './signalEngine';
import type { RadioFrame } from './radio';
import type { Reception } from './broadcast';

const urls = [
  new URL('./programs/0.pcm', import.meta.url),
  new URL('./programs/1.pcm', import.meta.url),
  new URL('./programs/2.pcm', import.meta.url),
];
type Kind = 'original' | 'recovered';
type Session = { ctx: AudioContext; node?: AudioWorkletNode; original?: AudioBufferSourceNode };

export function useRadio(settings: Reception, samples: Float32Array | null, report: (msg: string | null) => void) {
  const p = settings.params;
  const source = useMemo(() => buildBasebandAudio(p, samples), [p.audioSource, p.fmHz, samples]);
  const [voices, setVoices] = useState<Uint8Array[]>([]);
  const enabled = settings.rivals.length > 0;
  useEffect(() => {
    if (!enabled || voices.length) return;
    const abort = new AbortController();
    void Promise.all(
      urls.map(async (url) => {
        const res = await fetch(url, { signal: abort.signal });
        if (!res.ok) throw Error();
        return new Uint8Array(await res.arrayBuffer());
      }),
    ).then(setVoices, () => {
      if (!abort.signal.aborted) report('Voice clips unavailable. Toggle stations to retry.');
    });
    return () => abort.abort();
  }, [enabled, voices, report]);

  const session = useRef<Session | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [loading, setLoading] = useState(false);
  const [live, setLive] = useState<{ settings: Reception; frame: RadioFrame } | null>(null);
  const preview = useMemo(() => previewFrame(settings, source, voices), [settings, source, voices]);
  const frame = live?.settings === settings ? live.frame : preview;
  const scope = useMemo(() => describeFrame(frame, p), [frame, p]);

  function release() {
    const old = session.current;
    session.current = null;
    old?.node?.port.close();
    old?.node?.disconnect();
    old?.original?.disconnect();
    if (old) void old.ctx.close().catch(() => undefined);
  }
  useEffect(() => release, []);
  function stop() {
    release();
    setKind(null);
    setLive(null);
    setLoading(false);
  }

  async function toggle(next: Kind) {
    stop();
    report(null);
    if (next === kind) return;
    let current: Session | null = null;
    try {
      const ctx = new AudioContext({ sampleRate: LAB_SAMPLE_RATE });
      current = session.current = { ctx };
      setLoading(true);
      setKind(next);
      await ctx.resume();
      if (session.current !== current) return;
      if (next === 'original') {
        const original = (current.original = ctx.createBufferSource());
        const buf = ctx.createBuffer(1, source.length, LAB_SAMPLE_RATE);
        buf.getChannelData(0).set(source);
        original.buffer = buf;
        original.connect(ctx.destination);
        original.onended = () => {
          if (session.current === current) stop();
        };
        original.start();
      } else {
        await ctx.audioWorklet.addModule(workletUrl);
        if (current !== session.current) return;
        current.node = new AudioWorkletNode(ctx, 'commworld-radio', {
          numberOfInputs: 0,
          outputChannelCount: [1],
        });
        current.node.onprocessorerror = () => {
          if (session.current !== current) return;
          stop();
          report('Receiver processing failed. Press Play to retry.');
        };
        current.node.connect(ctx.destination);
      }
      setLoading(false);
    } catch {
      if (current !== session.current) return;
      stop();
      report('Audio unavailable. Use a secure connection and a browser with AudioWorklet support.');
    }
  }

  const last = useRef<{
    node: AudioWorkletNode;
    source: Float32Array;
    voices: Uint8Array[];
    revision: number;
  } | null>(null);
  useEffect(() => {
    const node = session.current?.node;
    if (!node || loading || kind !== 'recovered') {
      last.current = null;
      return;
    }
    const prior = last.current;
    const revision = (prior?.revision ?? 0) + 1;
    node.port.onmessage = ({ data }) => {
      if (node === session.current?.node && data.revision === revision) setLive({ settings, frame: data.frame });
    };
    node.port.postMessage({
      settings,
      revision,
      source: prior?.node === node && source === prior.source ? undefined : source,
      voices: prior?.node === node && voices === prior.voices ? undefined : voices,
    });
    last.current = { node, source, voices, revision };
  }, [kind, loading, settings, source, voices]);

  return { scope, kind, toggle, loading, streaming: live?.settings === settings };
}
