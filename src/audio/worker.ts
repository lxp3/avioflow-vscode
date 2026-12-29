import { parentPort, workerData } from "node:worker_threads";
import { statSync } from "node:fs";
import { setImmediate as yieldTask } from "node:timers/promises";
import { basename } from "node:path";
import * as av from "avioflow";
import {
  codecs,
  wavCodecs,
  rates,
  bitrates,
  output,
  envelope,
  type Edit,
  type Format,
  type PCMType,
} from "../shared/processing";
import { computeSpectrogramPixels, spectrumSettings } from "../shared/spectrogram";
import type { Info, Reply, Source, Span, View, Work } from "../shared/protocol";
import { accumulate } from "./peaks";

const port = parentPort!;
const { file, raw } = workerData as Source;
function send(reply: Reply, transfer: ArrayBuffer[] = []) {
  port.postMessage(reply, transfer);
}
let converter: av.AudioConverter | undefined;
let readId = -1;
let info: Info,
  reader: av.AudioDecoder | undefined,
  cursor = -1,
  generation = 0,
  cancelExport = false;
function open(index?: number) {
  return new av.AudioDecoder(file, { ...raw, streamIndex: index, dtype: "f32" });
}
function init(index?: number) {
  const start = performance.now();
  const d = new av.AudioDecoder(file, { ...raw, streamIndex: index });
  try {
    const media = d.info();
    const streams = media.streams.filter((s) => s.mediaType === "audio");
    const s =
      index === undefined
        ? (streams.find((s) => s.isDefault) ?? streams[0])
        : streams.find((s) => s.index === index);
    if (!s) throw Error("文件中没有可用音轨");
    const rate = s.sampleRate,
      channels = s.channels;
    const frames = Math.round((s.duration > 0 ? s.duration : media.duration) * rate);
    if (!Number.isSafeInteger(frames) || frames <= 0 || !channels || !rate)
      throw Error("无法确定音轨时长或采样格式");
    const sampleFormat = d.read()?.samples.constructor.name.replace("Array", "") ?? "—";
    const enc = av.capabilities("encoders"),
      mux = av.capabilities("muxers");
    info = {
      sampleFormat,
      name: basename(file),
      path: file,
      size: statSync(file).size,
      bitRate: s.bitRate,
      container: media.container,
      codec: s.codec,
      rate,
      channels,
      frames,
      index: s.index,
      tracks: streams.map((t) => ({
        index: t.index,
        label: [t.index, t.codec, t.language, t.sampleRate + " Hz", t.channels + " ch"]
          .filter(Boolean)
          .join(" · "),
      })),
      openMs: Math.round(performance.now() - start),
      pcm: (Object.keys(wavCodecs) as PCMType[]).filter((k) => wavCodecs[k] in enc),
      formats: (Object.keys(codecs) as Format[]).filter(
        (k) => codecs[k] in enc && (k === "m4a" ? "ipod" : k) in mux,
      ),
    };
    send({ type: "info", info });
  } finally {
    d.close();
  }
}
function valid(r: Span) {
  if (
    !info ||
    !Number.isSafeInteger(r.start) ||
    !Number.isSafeInteger(r.end) ||
    r.start < 0 ||
    r.start >= r.end ||
    r.end > info.frames
  )
    throw Error("无效的音频范围");
}
function prepare(edit: Edit) {
  valid(edit);
  const { rate, channels } = output(edit, info);
  if (
    !info.formats.includes(edit.format) ||
    (edit.format === "wav" && !info.pcm.includes(edit.pcm)) ||
    ![0, ...rates(edit.format)].includes(edit.rate) ||
    ![0, 1, 2].includes(edit.channels) ||
    (edit.format === "mp3" && channels > 2) ||
    ![0, ...bitrates(edit.format, rate, channels)].includes(edit.kbps) ||
    !Number.isFinite(edit.gain) ||
    edit.gain < -60 ||
    edit.gain > 24 ||
    ![edit.fadeIn, edit.fadeOut].every(
      (t) => Number.isFinite(t) && t >= 0 && t <= ((edit.end - edit.start) * 1000) / info.rate,
    )
  )
    throw Error("无效的音频处理参数");
  return rate === info.rate && channels === info.channels
    ? undefined
    : new av.AudioConverter({ sampleRate: rate, channels, dtype: "f32" });
}
function processBlock(
  block: av.Audio,
  start: number,
  edit: Edit,
  rate: number,
  convert?: av.AudioConverter,
): av.Audio {
  envelope(block.samples as Float32Array, start, block.channels, rate, edit);
  if (!convert) return block;
  const result = convert.process(block);
  if (start + block.frames < edit.end) return result;
  const tail = convert.finish();
  if (!tail?.frames) return result;
  const samples = new Float32Array(result.samples.length + tail.samples.length);
  samples.set(result.samples as Float32Array);
  samples.set(tail.samples as Float32Array, result.samples.length);
  return { ...result, samples, frames: result.frames + tail.frames };
}
function read(r: Extract<Work, { type: "read" }>) {
  valid(r);
  if ((r.end - r.start) * info.channels > 2 ** 21) throw Error("音频请求过大");
  reader ??= open(info.index);
  if (r.edit && (r.start < r.edit.start || r.end > r.edit.end)) throw Error("无效的试听范围");
  if (readId !== r.id || cursor !== r.start) {
    converter?.close();
    converter = r.edit ? prepare(r.edit) : undefined;
    readId = r.id;
  }
  if (cursor !== r.start) reader.seek(r.start / info.rate);
  const block = reader.readAll(r.end / info.rate);
  cursor = r.start + block.frames;
  const edit = r.edit && cursor < r.end ? { ...r.edit, end: cursor } : r.edit;
  const audio =
    edit && block.frames ? processBlock(block, r.start, edit, info.rate, converter) : block;
  const samples = audio.samples as Float32Array;
  send({ type: "audio", id: r.id, start: r.start, end: cursor, samples }, [
    samples.buffer as ArrayBuffer,
  ]);
}
async function graph(v: View, job: number) {
  valid(v);
  const current = () => job === generation;
  if (!Number.isInteger(v.width) || v.width < 1 || v.width > 16384) throw Error("无效的绘图参数");
  const { channels, rate } = info,
    length = v.end - v.start;
  const width = v.width,
    bins = Math.min(length, width);
  const height = Math.max(1, Math.min(Number.isInteger(v.height) ? v.height! : 256, 4096));
  const tiled = v.mode !== "wave" && width * height * channels > 8388608;
  const peaks = new Float32Array(bins * channels * 2);
  const spectrum =
    v.mode === "wave" || tiled ? undefined : new Uint8ClampedArray(width * height * channels * 4);
  const decoder = open(info.index);
  try {
    // Preserve FFT context on both sides of a tile and around a zoomed selection.
    const pad = v.mode === "wave" ? 0 : spectrumSettings.fftSize;
    let first = Math.max(-pad, -v.start);
    if (v.start + first) decoder.seek((v.start + first) / rate);
    let tail = new Float32Array(0);
    let last = Date.now(),
      x = 0;
    let peak = 0,
      power = 0,
      clipped = 0,
      count = 0;
    const step = Math.min(
      Math.floor(262144 / channels),
      Math.max(spectrumSettings.fftSize * 4, Math.ceil((64 * length) / width)),
    );
    for (let p = 0; p < length;) {
      if (!current()) return;
      const end = Math.min(length, p + step);
      const stop = Math.min(v.start + end + pad, info.frames);
      const already = v.start + first + tail.length / channels;
      const a = stop > already ? decoder.readAll(stop / rate) : null;
      const decoded = a?.samples as Float32Array | undefined;
      const window = tail.length
        ? new Float32Array(tail.length + (decoded?.length ?? 0))
        : (decoded ?? tail);
      if (tail.length) {
        window.set(tail);
        if (decoded) window.set(decoded, tail.length);
      }
      const offset = (p - first) * channels;
      const data = window.subarray(offset, offset + (end - p) * channels);
      const frames = data.length / channels;
      if (!frames) break;
      accumulate(peaks, data, channels, p, length);
      count += data.length;
      for (let i = 0; i < data.length; i++) {
        const sample = data[i];
        const absolute = Math.abs(sample);
        peak = Math.max(peak, absolute);
        power += sample * sample;
        if (absolute >= 1) clipped++;
      }
      if (pad) {
        const next = Math.min(width, Math.ceil(((p + frames) * width) / length - 0.5));
        for (let c = 0; c < channels && next > x; c++) {
          const mono = new Float32Array(window.length / channels);
          for (let i = 0; i < mono.length; i++) mono[i] = window[i * channels + c];
          for (let left = x; left < next; left += 512) {
            const size = Math.min(512, next - left);
            const pixels = computeSpectrogramPixels(mono, {
              origin: v.start + first,
              x0: left - (first * width) / length,
              width: size,
              totalWidth: (mono.length * width) / length,
              height,
              sampleRate: rate,
            });
            if (spectrum) {
              for (let y = 0; y < height; y++)
                spectrum.set(
                  pixels.subarray(y * size * 4, (y + 1) * size * 4),
                  ((c * height + y) * width + left) * 4,
                );
            } else {
              send({ type: "tile", id: v.id, channel: c, x: left, pixels, height, width }, [
                pixels.buffer as ArrayBuffer,
              ]);
              await yieldTask();
              if (!current()) return;
            }
          }
        }
        x = next;
      }
      p += frames;
      if (pad) {
        const keep = Math.max(first, p - pad);
        tail = window.slice((keep - first) * channels);
        first = keep;
      } else first = p;
      if (p < end) break;
      if (p < length && Date.now() - last > 200) {
        send({
          type: "graph",
          id: v.id,
          progress: p / length,
          graph: { width, height, frames: length, peaks },
        });
        last = Date.now();
      }
      await yieldTask();
    }
    if (current())
      send(
        {
          type: "graph",
          id: v.id,
          progress: 1,
          graph: {
            width,
            height,
            frames: length,
            peaks,
            spectrum,
            stats: count ? { peak, rms: Math.sqrt(power / count), clipped } : undefined,
          },
        },
        [peaks.buffer, ...(spectrum ? [spectrum.buffer] : [])],
      );
  } finally {
    decoder.close();
  }
}
async function save(r: Extract<Work, { type: "export" }>) {
  const convert = prepare(r);
  cancelExport = false;
  const { rate, channels } = info;
  let d: av.AudioDecoder | undefined;
  let e: av.AudioEncoder | undefined;
  try {
    d = open(info.index);
    if (r.start) d.seek(r.start / rate);
    e = new av.AudioEncoder(r.path, {
      codec: r.format === "wav" ? wavCodecs[r.pcm] : codecs[r.format],
      sampleRate: output(r, info).rate,
      channels: output(r, info).channels,
      ...(r.kbps ? { bitRate: r.kbps * 1000 } : {}),
    });
    let last = 0;
    for (let p = r.start; p < r.end;) {
      if (cancelExport) throw Error("已取消导出");
      const stop = Math.min(r.end, p + Math.floor(262144 / channels));
      const a = d.readAll(stop / rate);
      if (!a.frames) break;
      const audio = processBlock(
        a,
        p,
        p + a.frames < stop ? { ...r, end: p + a.frames } : r,
        rate,
        convert,
      );
      if (audio.frames) e.write(audio);
      p += a.frames;
      if (p < stop) break;
      if (Date.now() - last > 150) {
        send({ type: "progress", fraction: Math.min(0.999, (p - r.start) / (r.end - r.start)) });
        last = Date.now();
      }
      await yieldTask();
    }
    if (cancelExport) throw Error("已取消导出");
    e.finish();
    e.close();
    e = undefined;
    send({ type: "progress", fraction: 1 });
  } finally {
    d?.close();
    convert?.close();
    e?.close();
  }
}
port.on("message", async (r: Work) => {
  try {
    switch (r.type) {
      case "ready":
        generation++;
        converter?.close();
        converter = undefined;
        reader?.close();
        reader = undefined;
        cursor = -1;
        init(r.index);
        break;
      case "read":
        read(r);
        break;
      case "view":
        await graph(r, ++generation);
        break;
      case "export":
        await save(r);
        break;
      case "cancel":
        cancelExport = true;
        break;
    }
  } catch (e) {
    send({
      type: "error",
      message: e instanceof Error ? e.message : String(e),
      fatal: r.type === "ready",
      exporting: r.type === "export",
    });
  }
});
