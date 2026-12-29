// Measure playback requests without rendering the timeline.
const { Worker } = require("node:worker_threads");
const { resolve } = require("node:path");
const { once } = require("node:events");
async function main() {
  const file = resolve(process.argv[2]);
  const t = performance.now(),
    rss = process.memoryUsage().rss;
  const w = new Worker(resolve(__dirname, "../out/audio/worker.js"), { workerData: { file } });
  async function request(q) {
    w.postMessage(q);
    const [m] = await once(w, "message");
    if (m.type === "error") throw Error(m.message);
    return m;
  }
  try {
    const { info } = await request({ type: "ready" });
    const open = performance.now() - t;
    const timings = [];
    for (const fraction of [0, 0.5, 0.9, 0.1, 0.75]) {
      const start = Math.floor(info.frames * fraction);
      const before = performance.now();
      const block = await request({
        type: "read",
        start,
        end: Math.min(info.frames, start + info.rate),
        id: 1,
      });
      if (!block.samples.length) throw Error("No samples");
      timings.push(+(performance.now() - before).toFixed(2));
    }
    console.log({
      bytes: info.size,
      openMs: +open.toFixed(2),
      seekAndReadMs: timings,
      rssDeltaMiB: +((process.memoryUsage().rss - rss) / 1048576).toFixed(2),
    });
  } finally {
    await w.terminate();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
