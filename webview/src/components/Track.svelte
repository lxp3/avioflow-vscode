<script lang="ts">
  import type { Graph } from "../../../src/shared/protocol";
  import { getFrequencyTicks } from "../../../src/shared/spectrogram";
  let {
    graph,
    channel,
    channels,
    rate,
    waveHeight,
    spectrumHeight = 0,
    dpr,
    played = 0,
    tile,
  }: {
    graph?: Graph;
    channel: number;
    channels: number;
    rate: number;
    waveHeight: number;
    spectrumHeight?: number;
    dpr: number;
    played?: number;
    tile?: HTMLCanvasElement;
  } = $props();
  let idle = $state<HTMLCanvasElement>(),
    active = $state<HTMLCanvasElement>(),
    heat = $state<HTMLCanvasElement>();
  let surface = $state<HTMLDivElement>();
  $effect(() => {
    if (tile && surface) surface.replaceChildren(tile);
  });
  $effect(() => {
    if (!heat || !spectrumHeight || tile) return;
    if (!graph?.spectrum) {
      heat.width = 0;
      return;
    }
    const { width, height, spectrum } = graph;
    const start = channel * width * height * 4;
    heat.width = width;
    heat.height = height;
    heat
      .getContext("2d")!
      .putImageData(
        new ImageData(
          spectrum.subarray(start, start + width * height * 4) as Uint8ClampedArray<ArrayBuffer>,
          width,
          height,
        ),
        0,
        0,
      );
  });
  $effect(() => {
    if (!idle || !active || !waveHeight) return;
    if (!graph) {
      idle.width = active.width = 0;
      return;
    }
    const { width, peaks, frames } = graph;
    const h = Math.round(waveHeight * dpr),
      y = h / 2;
    const bins = peaks.length / (2 * channels);
    const path = new Path2D();
    const dots = new Path2D();
    for (let x = 0; x < bins; x++) {
      const i = (x * channels + channel) * 2;
      const bottom = y - peaks[i] * y * 0.94;
      if (frames <= width) {
        const step = width / bins,
          px = (x + 0.5) * step;
        path.lineTo(px, bottom);
        if (step >= 6 * dpr) {
          dots.moveTo(px + 2 * dpr, bottom);
          dots.arc(px, bottom, 2 * dpr, 0, Math.PI * 2);
        }
      } else {
        const top = Math.floor(y - peaks[i + 1] * y * 0.94);
        path.rect(x, top, 1, Math.max(1, Math.ceil(bottom) - top));
      }
    }
    const colors = channel % 2 ? ["#b8d7f2", "#1976d2"] : ["#efb7b7", "#d32f2f"];
    for (const [index, canvas] of [idle, active].entries()) {
      canvas.width = width;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.strokeStyle = ctx.fillStyle = colors[index];
      ctx.lineWidth = Math.max(1, 1.2 * dpr);
      ctx.lineJoin = "round";
      if (frames <= width) {
        ctx.stroke(path);
        ctx.fill(dots);
      } else ctx.fill(path);
    }
  });
</script>

{#if waveHeight}
  <div class="wave" style:height={waveHeight + "px"}>
    <canvas bind:this={idle}></canvas>
    <canvas
      bind:this={active}
      style:clip-path={"inset(0 " + (100 - 100 * Math.max(0, Math.min(1, played))) + "% 0 0)"}
    ></canvas>
  </div>
{/if}
{#if spectrumHeight}
  <div class="heat" style:height={spectrumHeight + "px"}>
    {#if tile}<div bind:this={surface}></div>{:else}<canvas bind:this={heat}></canvas>{/if}
    {#each getFrequencyTicks(rate, spectrumHeight) as tick}
      <small
        style:top={Math.max(7, Math.min(spectrumHeight - 7, (tick.top * spectrumHeight) / 100)) +
          "px"}
      >
        {tick.hz >= 1000 ? tick.hz / 1000 + "k" : Math.round(tick.hz)} Hz
      </small>
    {/each}
  </div>
{/if}

<style>
  .wave,
  .heat {
    position: relative;
    overflow: hidden;
  }
  .wave {
    background: linear-gradient(
      transparent calc(50% - 0.5px),
      #c8d5cd 50%,
      transparent calc(50% + 0.5px)
    );
  }
  .heat {
    background: #000004;
  }
  canvas,
  .heat :global(canvas) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  small {
    position: absolute;
    right: 3px;
    transform: translateY(-50%);
    font: 10px var(--mono);
    background: #0009;
    color: white;
    padding: 0 3px;
  }
</style>
