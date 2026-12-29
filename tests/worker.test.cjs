const { test } = require("node:test");
const assert = require("node:assert/strict");
const { join } = require("node:path");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { Worker } = require("node:worker_threads");
const av = require("../out/node_modules/avioflow");
const { defaults } = require("../out/shared/processing");
const { accumulate } = require("../out/audio/peaks");
const { createFrequencyAxis, computeSpectrogramPixels } = require("../out/shared/spectrogram");
test("default export is 16 kHz mono S16 WAV", () => {
  const { format, rate, channels, pcm } = defaults();
  assert.deepEqual([format, rate, channels, pcm], ["wav", 16000, 1, "S16"]);
});
test("stereo peaks and frequency scale", () => {
  const peaks = new Float32Array(8);
  accumulate(peaks, Float32Array.of(-1, 1, 0.5, -0.5, 0.25, 0), 2, 0, 3);
  assert.deepEqual([...peaks], [-1, 0.5, -0.5, 1, 0.25, 0.25, 0, 0]);
  const axis = createFrequencyAxis(16000);
  assert(Math.abs(axis.frequencyAt(axis.fractionOf(440)) - 440) < 1e-6);
  assert(axis.fractionOf(1000) > 0.3);
  const tone = Float32Array.from({ length: 8192 }, (_, i) => 0.5 * Math.sin((i * Math.PI) / 8));
  const opts = { sampleRate: 16000, width: 8, totalWidth: 128, x0: 45, height: 240 };
  const image = computeSpectrogramPixels(tone, opts);
  const tile = computeSpectrogramPixels(tone.subarray(811), {
    ...opts,
    origin: 811,
    totalWidth: (tone.length - 811) / 64,
    x0: 45 - 811 / 64,
  });
  assert.deepEqual(image, tile);
  const brightness = Array.from({ length: 240 }, (_, row) => image[row * 32 + 1]);
  assert(
    Math.abs(brightness.indexOf(Math.max(...brightness)) - (1 - axis.fractionOf(1000)) * 240) < 4,
  );
});
test(
  "worker reads, seeks, cancels stale graphs and exports exact range",
  { timeout: 30000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "avf-preview-"));
    const file = join(dir, "audio.wav");
    const samples = Float32Array.from({ length: 64000 }, (_, i) => Math.sin(i * 0.08) * 0.4);
    av.saveAudio(file, { sampleRate: 16000, samples }, { codec: "pcm_s16le" });
    const w = new Worker(join(__dirname, "../out/audio/worker.js"), { workerData: { file } });
    t.after(async () => {
      await w.terminate();
      rmSync(dir, { recursive: true, force: true });
    });
    function request(message, accept = () => true) {
      return new Promise((resolve, reject) => {
        function recv(r) {
          if (r.type !== "error" && !accept(r)) return;
          w.off("message", recv);
          if (r.type === "error") reject(Error(r.message));
          else resolve(r);
        }
        w.on("message", recv);
        w.postMessage(message);
      });
    }
    const { info } = await request({ type: "ready" });
    assert.equal(info.frames, 64000);
    assert.equal(info.path, file);
    assert.equal(info.sampleFormat, "Int16");
    for (const start of [0, 3200, 48000, 50]) {
      const r = await request({ type: "read", start, end: start + 3200, id: 4 });
      assert(r.samples instanceof Float32Array);
      assert.equal(r.samples.length, 3200);
      assert(Math.abs(r.samples[120] - samples[start + 120]) < 0.0001);
    }
    const v = {
      type: "view",
      start: 0,
      end: 64000,
      width: 512,
      mode: "both",
      id: 1,
    };
    w.postMessage(v);
    const { graph } = await request({ ...v, id: 2 }, (r) => r.id === 2 && r.progress === 1);
    assert.equal(graph.peaks.length, 1024);
    assert.equal(graph.spectrum.length, 512 * 256 * 4);
    const zoom = await request(
      { ...v, start: 2000, end: 2032, id: 3, height: 450 },
      (r) => r.id === 3 && r.progress === 1,
    );
    assert.equal(zoom.graph.spectrum.length, 512 * 450 * 4);
    assert.equal(zoom.graph.peaks.length, 64);
    assert(zoom.graph.stats.peak > 0);
    let covered = 0;
    const large = await request(
      { ...v, id: 5, start: 100, end: 116, width: 4097, height: 2048 },
      (r) => {
        if (r.type === "tile") {
          assert.equal(r.x, covered);
          covered += r.pixels.length / (4 * r.height);
        }
        return r.id === 5 && r.progress === 1;
      },
    );
    assert.equal(covered, 4097);
    assert.equal(large.graph.spectrum, undefined);
    const path = join(dir, "clip.flac");
    await request(
      { type: "export", start: 100, end: 5100, ...defaults("flac"), path },
      (r) => r.fraction === 1,
    );
    assert.equal(av.loadAudio(path).frames, 5000);
    const edit = {
      ...defaults("wav"),
      start: 400,
      end: 32400,
      gain: -6,
      fadeIn: 400,
      fadeOut: 200,
      channels: 2,
      rate: 24000,
      pcm: "F32",
    };
    const clip = join(dir, "edit.wav");
    await request({ type: "export", path: clip, ...edit }, (r) => r.fraction === 1);
    const converted = av.loadAudio(clip, { dtype: "f32" });
    assert.equal(converted.frames, 48000);
    assert.equal(converted.channels, 2);
    const first = await request({ type: "read", id: 13, start: 400, end: 16400, edit });
    const second = await request({ type: "read", id: 13, start: 16400, end: 32400, edit });
    const preview = Float32Array.from([...first.samples, ...second.samples]);
    assert.equal(preview.length, converted.samples.length);
    assert(preview.every((v, i) => Math.abs(v - converted.samples[i]) < 1e-6));
    assert(Math.abs(preview[0]) < 0.001 && Math.abs(preview.at(-1)) < 0.001);
    for (const pcm of info.pcm) {
      const path = join(dir, pcm + ".wav");
      await request(
        { type: "export", ...defaults("wav"), pcm, start: 100, end: 5100, path },
        (r) => r.fraction === 1,
      );
      assert.equal(av.loadAudio(path).frames, 5000);
    }
    for (const format of info.formats) {
      const path = join(dir, "other." + format);
      await request(
        {
          type: "export",
          ...defaults(format),
          start: 0,
          end: 32000,
          path,
          kbps: ["ogg", "mp3", "m4a"].includes(format) ? 32 : 0,
        },
        (r) => r.fraction === 1,
      );
      assert(av.loadAudio(path).frames >= 31000);
    }
    await assert.rejects(request({ type: "read", start: -1, end: 10, id: 3 }), /范围/);
  },
);
