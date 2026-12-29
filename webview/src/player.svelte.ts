import { output, type Edit } from "../../src/shared/processing";
import type { Info, Span } from "../../src/shared/protocol";
import { send } from "./bridge";
import { clamp } from "./timeline";

// Schedule buffers on the audio clock. UI animation only reads the clock.
let sequence = 0;
export class Player {
  position = $state(0);
  playing = $state(false);
  volume = $state(0.85);
  loop = $state(false);
  mute = $state<number[]>([]);
  private ctx?: AudioContext;
  private gain?: GainNode;
  private nodes = new Set<AudioBufferSourceNode>();
  private id = 0;
  private raf = 0;
  private pending = false;
  private range: Span;
  private next = 0;
  private until = 0;
  private queue: { time: number; start: number; end: number }[] = [];
  constructor(readonly info: Info) {
    this.range = { start: 0, end: info.frames };
  }
  editing = $state(false);
  private edit?: Edit;
  play(range?: Span, edit?: Edit) {
    this.pause();
    this.edit = edit;
    this.editing = !!edit;
    this.range = range ?? { start: 0, end: this.info.frames };
    if (this.position < this.range.start || this.position >= this.range.end)
      this.position = this.range.start;
    const ctx = (this.ctx ??= new AudioContext());
    if (!this.gain) {
      this.gain = ctx.createGain();
      this.gain.connect(ctx.destination);
    }
    this.gain.gain.value = this.volume;
    void ctx.resume();
    this.playing = true;
    this.next = this.position;
    this.until = 0;
    this.tick();
  }
  private tick = () => {
    if (!this.playing) return;
    const now = this.ctx!.currentTime;
    while (this.queue.length > 1 && this.queue[1].time <= now) this.queue.shift();
    const current = this.queue[0];
    if (current && now >= current.time) {
      const passed = Math.floor((now - current.time) * this.info.rate);
      this.position =
        this.until === Infinity
          ? current.start + (passed % (current.end - current.start))
          : Math.min(current.end, current.start + passed);
    }
    const { rate, channels } = this.info;
    const limit = Math.min(6, (6 * 1024 * 1024) / (rate * channels));
    if (!this.pending && this.until - now < limit && this.nodes.size < 8) {
      if (this.next >= this.range.end && this.loop) this.next = this.range.start;
      if (this.next < this.range.end) {
        this.pending = true;
        send({
          type: "read",
          edit: this.edit,
          id: this.id,
          start: this.next,
          end: Math.min(
            this.range.end,
            this.next + Math.min(rate * 2, Math.floor(2097152 / channels)),
          ),
        });
      } else if (now >= this.until) {
        this.position = this.range.end;
        this.pause();
        return;
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };
  receive(id: number, start: number, end: number, samples: Float32Array) {
    if (id !== this.id || !this.playing) return;
    this.pending = false;
    if (!samples.length) {
      this.range = { ...this.range, end: start };
      if (start <= this.range.start) this.pause();
      this.next = start;
      return;
    }
    const { rate, channels } = this.edit ? output(this.edit, this.info) : this.info,
      ctx = this.ctx!;
    const n = samples.length / channels;
    const count = Math.min(2, channels);
    // Web Audio restricts buffer sample rates to the implementation's range.
    const playbackRate = Math.max(8000, Math.min(96000, rate));
    const buffer = ctx.createBuffer(count, n, playbackRate);
    for (let c = 0; c < channels; c++) {
      if (!this.edit && this.mute.includes(c)) continue;
      const out = buffer.getChannelData(c % count);
      const scale = 1 / Math.ceil((channels - (c % count)) / count);
      for (let i = 0; i < n; i++) out[i] += samples[i * channels + c] * scale;
    }
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rate / playbackRate;
    node.connect(this.gain!);
    node.onended = () => {
      this.nodes.delete(node);
      node.disconnect();
    };
    this.nodes.add(node);
    const time = this.until >= ctx.currentTime ? this.until : ctx.currentTime + 0.025;
    this.next = end;
    this.queue.push({ time, start, end: this.next });
    node.loop = this.loop && start === this.range.start && this.next === this.range.end;
    node.start(time);
    this.until = node.loop ? Infinity : time + n / rate;
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.gain) this.gain.gain.value = v;
  }
  seek(frame: number, range?: Span) {
    this.position = clamp(frame, 0, this.info.frames);
    if (this.playing) this.play(range);
  }
  toggleMute(c: number) {
    this.mute = this.mute.includes(c) ? this.mute.filter((x) => x !== c) : [...this.mute, c];
    if (this.playing) this.play(this.range);
  }
  pause() {
    this.id = ++sequence;
    this.playing = false;
    this.editing = false;
    this.pending = false;
    cancelAnimationFrame(this.raf);
    for (const n of this.nodes) {
      n.stop();
      n.disconnect();
    }
    this.nodes.clear();
    this.queue = [];
  }
  dispose() {
    this.pause();
    void this.ctx?.close();
  }
}
