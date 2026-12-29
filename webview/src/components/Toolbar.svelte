<script lang="ts">
  import Play from "lucide-svelte/icons/play";
  import Pause from "lucide-svelte/icons/pause";
  import Repeat2 from "lucide-svelte/icons/repeat-2";
  import Square from "lucide-svelte/icons/square";
  import Volume2 from "lucide-svelte/icons/volume-2";
  import ZoomIn from "lucide-svelte/icons/zoom-in";
  import ZoomOut from "lucide-svelte/icons/zoom-out";
  import RotateCw from "lucide-svelte/icons/rotate-cw";
  import { clock, length } from "../timeline";
  import type { Preview } from "../state.svelte";
  let { preview, reset }: { preview: Preview; reset: () => void } = $props();
  const p = $derived(preview.player!);
</script>

<header>
  <button
    class="play"
    title={p.playing ? "暂停 (Space)" : "播放 (Space)"}
    onclick={() => preview.toggle()}
  >
    {#if p.playing}<Pause />{:else}<Play />{/if}
  </button>
  <button
    title="停止"
    onclick={() => {
      p.pause();
      p.position = preview.selection?.start ?? 0;
    }}
  >
    <Square />
  </button>
  <button
    title="循环 (L)"
    aria-pressed={p.loop}
    onclick={() => {
      p.loop = !p.loop;
      if (p.playing) p.play(preview.selection);
    }}
  >
    <Repeat2 />
  </button>
  <time>{clock(p.position / p.info.rate)} <span>/ {clock(p.info.frames / p.info.rate)}</span></time>
  <label class="volume">
    <Volume2 /><input
      type="range"
      aria-label="音量"
      min="0"
      max="1"
      step=".01"
      value={p.volume}
      oninput={(e) => p.setVolume(e.currentTarget.valueAsNumber)}
    />
  </label>
  <div class="spacer"></div>
  <div class="modes">
    {#each ["wave", "spectrum", "both"] as mode, i}
      <button
        aria-pressed={preview.mode === mode}
        onclick={() => (preview.mode = mode as typeof preview.mode)}
      >
        {["波形", "频谱", "组合"][i]}
      </button>
    {/each}
  </div>
  <div class="zoom-group">
    <button title="缩小 (-)" onclick={() => preview.zoom(1 / 1.5)}><ZoomOut /></button>
    <input
      class="zoom"
      aria-label="缩放倍数"
      type="number"
      min="1"
      step="any"
      value={+(p.info.frames / length(preview.view)).toFixed(2)}
      onchange={(e) => {
        const n = e.currentTarget.valueAsNumber;
        if (n >= 1) preview.zoom((n * length(preview.view)) / p.info.frames);
      }}
    />
    <button title="放大 (+)" onclick={() => preview.zoom(1.5)}><ZoomIn /></button>
    <button title="重置播放、选区、视图和音频处理设置" aria-label="重置" onclick={reset}>
      <RotateCw />
    </button>
  </div>
</header>

<style>
  .zoom-group {
    max-width: 100%;
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .modes {
    flex: none;
    display: flex;
    border: 1px solid var(--line);
    border-radius: 7px;
    overflow: hidden;
    margin-right: 8px;
  }
  .modes button {
    border-radius: 0;
    padding: 0 14px;
  }
  .modes button + button {
    border-left: 1px solid var(--line);
  }
</style>
