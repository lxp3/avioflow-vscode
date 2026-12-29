import type { Graph, Info, Mode, Reply, Span } from "../../src/shared/protocol";
import { Player } from "./player.svelte";
import { host, send } from "./bridge";
import { length, viewport, zoom } from "./timeline";
export class Preview {
  player = $state<Player>();
  view = $state<Span>({ start: 0, end: 1 });
  selection = $state<Span>();
  mode = $state<Mode>("wave");
  graph = $state.raw<Graph>();
  progress = $state(0);
  error = $state("");
  waveHeight = $state(132);
  spectrumHeight = $state(240);
  width = $state(0);
  tiles = $state.raw<HTMLCanvasElement[]>([]);
  dpr = $state(window.devicePixelRatio);
  id = 0;
  private cache = new Map<string, Graph>();
  private key = "";
  private bytes = 0;
  ready(index?: number) {
    this.release();
    this.error = "";
    send({ type: "ready", index });
  }
  release() {
    this.player?.dispose();
    this.player = undefined;
    this.tiles = [];
    this.graph = undefined;
    this.selection = undefined;
    this.cache.clear();
    this.bytes = 0;
    this.id++;
  }
  save() {
    const p = this.player;
    if (p)
      host.setState({
        file: p.info.name,
        index: p.info.index,
        position: p.position,
        view: { ...this.view },
      });
  }
  init(info: Info) {
    const saved = host.getState();
    this.player = new Player(info);
    const same = saved?.file === info.name && saved.index === info.index;
    if (same) this.player.position = Math.min(saved.position, info.frames);
    this.view = same
      ? viewport(saved.view.start, length(saved.view), info.frames)
      : { start: 0, end: Math.min(info.frames, info.rate * 120) };
  }
  receive(m: Reply) {
    switch (m.type) {
      case "info":
        this.init(m.info);
        break;
      case "audio":
        this.player?.receive(m.id, m.start, m.end, m.samples);
        break;
      case "error":
        this.error = m.message;
        if (m.fatal) this.release();
        else this.player?.pause();
        break;
      case "tile": {
        if (m.id !== this.id || !this.player) return;
        let canvas = this.tiles[m.channel];
        if (!canvas) {
          canvas = document.createElement("canvas");
          canvas.width = m.width;
          canvas.height = m.height;
          this.tiles[m.channel] = canvas;
          this.tiles = [...this.tiles];
        }
        canvas
          .getContext("2d")!
          .putImageData(
            new ImageData(
              m.pixels as Uint8ClampedArray<ArrayBuffer>,
              m.pixels.length / (4 * m.height),
              m.height,
            ),
            m.x,
            0,
          );
        break;
      }
      case "graph": {
        if (m.id !== this.id || !this.player) return;
        this.graph = m.graph;
        this.progress = m.progress;
        if (m.progress === 1) {
          if (this.tiles.length) return;
          const size = (g: Graph) => g.peaks.byteLength + (g.spectrum?.byteLength ?? 0);
          this.cache.set(this.key, m.graph);
          this.bytes += size(m.graph);
          while (this.bytes > 16 * 1024 * 1024) {
            const [key, old] = this.cache.entries().next().value!;
            this.cache.delete(key);
            this.bytes -= size(old);
          }
        }
        break;
      }
    }
  }
  request() {
    if (!this.player || !this.width) return;
    const view = {
      ...this.view,
      width: Math.min(16384, Math.round(this.width * this.dpr)),
      mode: this.mode,
      height: this.mode === "wave" ? 0 : Math.round(this.spectrumHeight * this.dpr),
    };
    this.key = JSON.stringify(view);
    const id = ++this.id;
    const cached = this.cache.get(this.key);
    this.tiles = [];
    this.graph = cached;
    this.progress = cached ? 1 : 0;
    if (cached) {
      this.cache.delete(this.key);
      this.cache.set(this.key, cached);
      return;
    }
    const timer = setTimeout(() => send({ ...view, id, type: "view" }), 45);
    return () => clearTimeout(timer);
  }
  zoom(factor: number, x = 0.5) {
    if (this.player) this.view = zoom(this.view, x, factor, this.player.info.frames);
  }
  fit(range?: Span) {
    if (this.player) this.view = range ? { ...range } : { start: 0, end: this.player.info.frames };
  }
  reset() {
    if (!this.player) return;
    const { info } = this.player;
    this.player.dispose();
    this.player = new Player(info);
    this.error = "";
    this.selection = undefined;
    this.mode = "wave";
    this.waveHeight = 132;
    this.spectrumHeight = 240;
    this.fit();
    this.save();
  }
  toggle() {
    if (this.player?.playing) this.player.pause();
    else this.player?.play(this.selection);
  }
  seek(frame: number) {
    if (this.selection && (frame < this.selection.start || frame >= this.selection.end))
      this.selection = undefined;
    this.player?.seek(frame, this.selection);
  }
  keys(e: KeyboardEvent) {
    const p = this.player;
    if (
      !p ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      (e.target as HTMLElement)?.matches("input,select,textarea,button")
    )
      return;
    switch (e.key.toLowerCase()) {
      case " ":
        this.toggle();
        break;
      case "escape":
        this.selection = undefined;
        if (p.playing) p.play();
        break;
      case "arrowleft":
      case "arrowright":
        this.seek(
          p.position + (e.key === "ArrowLeft" ? -1 : 1) * p.info.rate * (e.shiftKey ? 5 : 1),
        );
        break;
      case "home":
        this.seek(0);
        this.view = viewport(0, length(this.view), p.info.frames);
        break;
      case "end":
        this.seek(p.info.frames);
        this.view = viewport(p.info.frames, length(this.view), p.info.frames);
        break;
      case "0":
        this.fit();
        break;
      case "+":
      case "=":
        this.zoom(1.5);
        break;
      case "-":
        this.zoom(1 / 1.5);
        break;
      case "l":
        p.loop = !p.loop;
        if (p.playing) p.play(this.selection);
        break;
      case "z":
        this.fit(this.selection);
        break;
      case "f":
        this.mode = this.mode === "wave" ? "spectrum" : this.mode === "spectrum" ? "both" : "wave";
        break;
      default:
        return;
    }
    e.preventDefault();
  }
}
