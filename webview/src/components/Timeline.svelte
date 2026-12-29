<script lang="ts">
  import { at, ruler, precise, clamp, length, ratio, viewport } from "../timeline";
  import type { Preview } from "../state.svelte";
  import X from "lucide-svelte/icons/x";
  import Track from "./Track.svelte";
  let { preview }: { preview: Preview } = $props();
  const p = $derived(preview.player!);
  const info = $derived(p.info);
  const view = $derived(preview.view);
  const waveHeight = $derived(preview.mode === "spectrum" ? 0 : preview.waveHeight);
  const spectrumHeight = $derived(preview.mode === "wave" ? 0 : preview.spectrumHeight);
  const height = $derived(waveHeight + spectrumHeight);
  let drag = $state.raw<{
    y: number;
    x: number;
    start: number;
    pan: boolean;
    frame: number;
    playing: boolean;
    seek: boolean;
    shift?: { start: number; end: number };
    handle?: "start" | "end";
  }>();
  const ticks = $derived(ruler(view, info.rate, preview.width));
  function x(e: PointerEvent | WheelEvent) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return clamp((e.clientX - rect.left) / rect.width, 0, 1);
  }
  function down(e: PointerEvent) {
    const element = e.currentTarget as HTMLElement;
    element.setPointerCapture(e.pointerId);
    element.focus();
    const frame = at(view, x(e));
    const pan = e.shiftKey || e.button === 1;
    const hit = 8 / preview.width;
    const s = preview.selection;
    const left = s ? Math.abs(ratio(s.start, view) - x(e)) : Infinity;
    const right = s ? Math.abs(ratio(s.end, view) - x(e)) : Infinity;
    const handle = pan || Math.min(left, right) > hit ? undefined : left <= right ? "start" : "end";
    const seek =
      !handle &&
      !pan &&
      !e.ctrlKey &&
      !e.metaKey &&
      p.position > view.start &&
      Math.abs((ratio(p.position, view) - x(e)) * preview.width) < 6;
    const shift =
      !e.ctrlKey &&
      !e.metaKey &&
      !pan &&
      !handle &&
      preview.selection &&
      frame > preview.selection.start &&
      frame < preview.selection.end &&
      !seek
        ? { ...preview.selection }
        : undefined;
    drag = {
      y: e.clientY - element.getBoundingClientRect().top,
      shift,
      x: e.clientX,
      start: view.start,
      pan,
      frame,
      playing: p.playing,
      seek,
      handle,
    };
    if (!pan) p.pause();
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const delta = e.clientX - drag.x;
    if (drag.pan) {
      preview.view = viewport(
        drag.start - (delta / preview.width) * length(view),
        length(view),
        info.frames,
      );
      return;
    }
    const frame = at(view, x(e));
    if (drag.shift) {
      preview.selection = viewport(
        drag.shift.start + frame - drag.frame,
        length(drag.shift),
        info.frames,
      );
      p.position = preview.selection.start;
      return;
    }
    if (drag.handle && preview.selection) {
      const s = preview.selection;
      if (drag.handle === "start") s.start = Math.min(frame, s.end - 1);
      else s.end = Math.max(frame, s.start + 1);
      p.position = s.start;
      return;
    }
    if (drag.seek) {
      preview.seek(frame);
      return;
    }
    if (Math.abs(delta) > 3 && frame !== drag.frame) {
      preview.selection = { start: Math.min(frame, drag.frame), end: Math.max(frame, drag.frame) };
      p.position = preview.selection.start;
    }
  }
  function up(e: PointerEvent) {
    if (!drag) return;
    if (!drag.pan) {
      if (!drag.handle && Math.abs(drag.x - e.clientX) <= 3) {
        preview.selection = undefined;
        preview.seek(at(view, x(e)));
      }
      if (drag.playing) p.play(preview.selection);
    }
    drag = undefined;
  }
  function resize(e: PointerEvent, wave: boolean) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const start = e.clientY,
      h = wave ? waveHeight : spectrumHeight;
    el.onpointermove = (ev) => {
      const n = h + Math.round((ev.clientY - start) / info.channels);
      if (wave) preview.waveHeight = clamp(n, 48, 360);
      else preview.spectrumHeight = clamp(n, 48, 720);
    };
    el.onlostpointercapture = () => (el.onpointermove = null);
  }
</script>

<div class="tracks">
  <div class="labels">
    {#each Array(info.channels) as _, c}
      {@const channel =
        info.channels === 1
          ? "单声道"
          : info.channels === 2
            ? c
              ? "右声道"
              : "左声道"
            : "第" + (c + 1) + "声道"}
      <section style:height={height + "px"}>
        <strong title={channel}>
          ch-{c}
        </strong>
        <button
          title={p.editing ? "试听使用导出声道设置" : (p.mute.includes(c) ? "取消静音 · " : "静音 · ") + channel}
          aria-label={channel + "静音"}
          aria-pressed={p.mute.includes(c)}
          disabled={p.editing}
          onclick={() => p.toggleMute(c)}
        >
          静音
        </button>
      </section>
    {/each}
  </div>
  <div
    class="timeline"
    role="slider"
    tabindex="0"
    aria-label="播放位置"
    aria-valuenow={p.position}
    aria-valuemax={info.frames}
    bind:clientWidth={preview.width}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={() => (drag = undefined)}
    ondblclick={() => preview.fit()}
    onwheel={(e) => {
      e.preventDefault();
      preview.zoom(e.deltaY > 0 ? 0.8 : 1.25, x(e));
    }}
  >
    <div class="ruler">
      {#each ticks as tick}
        <span style:left={tick.x + "px"} class:major={!!tick.label}>
          {#if tick.label && tick.x + tick.label.length * 7 + 8 < preview.width}{tick.label}{/if}
        </span>
      {/each}
    </div>
    {#each Array(info.channels) as _, c}
      <section style:height={height + "px"}>
        <Track
          graph={preview.graph}
          tile={preview.tiles[c]}
          channel={c}
          channels={info.channels}
          rate={info.rate}
          dpr={preview.dpr}
          {waveHeight}
          {spectrumHeight}
          played={ratio(p.position, view)}
        />
      </section>
    {/each}
    {#if preview.selection && preview.selection.end >= view.start && preview.selection.start <= view.end}
      {@const s = preview.selection}
      <div
        class="selection"
        title="拖动移动选区，Ctrl / ⌘ 拖动重新选择"
        style:left={Math.max(-0.05, ratio(s.start, view)) * 100 + "%"}
        style:right={Math.max(-0.05, 1 - ratio(s.end, view)) * 100 + "%"}
      >
        <b></b><b></b>
      </div>
      {#if drag && !drag.pan && !drag.seek}
        <output
          style:top={Math.max(25, drag.y - 36) + "px"}
          style:left={clamp(
            ratio(s.start, view) * preview.width,
            4,
            Math.max(4, preview.width - 300),
          ) + "px"}
        >
          {precise(s.start, info.rate, s)} – {precise(s.end, info.rate, s)} · {length(s)} 帧
        </output>
      {/if}
    {/if}
    <i style:left={ratio(p.position, view) * 100 + "%"}></i>
  </div>
</div>
<div class="grips">
  {#each [true, false] as wave}
    {#if wave ? waveHeight : spectrumHeight}
      <button
        class="resize"
        title={(wave ? "波形" : "频谱") + "高度 · 双击恢复"}
        onpointerdown={(e) => resize(e, wave)}
        ondblclick={() => (wave ? (preview.waveHeight = 132) : (preview.spectrumHeight = 240))}
      >
        {preview.mode === "both" ? (wave ? "波形" : "频谱") : ""}
      </button>
    {/if}
  {/each}
</div>
{#if preview.selection}
  {@const s = preview.selection}
  <div class="readout">
    <span>起点 <strong>{precise(s.start, info.rate, s)}</strong></span>
    <span>终点 <strong>{precise(s.end, info.rate, s)}</strong></span>
    <span>时长 <strong>{precise(length(s), info.rate, s)}</strong></span>
    <span>{length(s)} 帧</span>
    <div class="spacer"></div>
    <button onclick={() => preview.fit(s)}>适应选区</button>
    <button
      title="清除选区"
      onclick={() => {
        preview.selection = undefined;
        if (p.playing) p.play();
      }}
    >
      <X />
    </button>
  </div>
{/if}

<style>
  output {
    position: absolute;
    z-index: 4;
    pointer-events: none;
    color: #fff;
    background: #195239e8;
    padding: 5px 9px;
    border-radius: 5px;
    font: 11px var(--mono);
    max-width: calc(100% - 8px);
  }
  .readout,
  .grips {
    display: flex;
    align-items: center;
  }
  .readout {
    gap: 14px;
    flex-wrap: wrap;
    padding: 4px 14px;
    background: #edf7f0;
    color: #35644a;
    font-size: 12px;
  }
  .readout strong {
    font: 600 12px var(--mono);
  }

  .timeline {
    position: relative;
    overflow: clip;
    touch-action: none;
    user-select: none;
    cursor: crosshair;
  }
  .selection {
    position: absolute;
    top: 0;
    bottom: 0;
    border: solid #27ac73;
    border-width: 0 2px;
    z-index: 2;
    cursor: grab;
    pointer-events: auto;
    background: rgba(42, 174, 113, 0.16);
  }
  .selection:active {
    cursor: grabbing;
  }
  .selection b {
    position: absolute;
    top: 2px;
    background: #228957;
    border: 1px solid white;
    border-radius: 4px;
    height: 20px;
    width: 10px;
    left: -6px;
    cursor: ew-resize;
    box-shadow: 0 1px 4px #0002;
  }
  .selection b:after {
    content: "";
    position: absolute;
    inset: 5px 3px;
    background: white;
  }
  .selection b + b {
    left: auto;
    right: -6px;
  }
  .tracks {
    flex: 1;
    min-height: 0;
    max-height: max(420px, 74vh);
    overflow: auto;
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    align-content: start;
    border-top: 1px solid var(--line);
  }
  .labels {
    padding-top: 24px;
    border-right: 1px solid var(--line);
  }
  .labels section {
    display: grid;
    place-content: center;
    text-align: center;
    gap: 2px;
  }
  .labels button {
    font-size: 14px;
    width: 58px;
    border-color: var(--line);
    min-width: 0;
    height: 30px;
  }
  section {
    position: relative;
    box-shadow: inset 0 -1px var(--line);
  }
  .ruler {
    height: 24px;
    background: var(--muted-bg);
    position: sticky;
    top: 0;
    z-index: 1;
  }
  .ruler span {
    position: absolute;
    bottom: 0;
    height: 5px;
    border-left: 1px solid #a6b8ad;
    white-space: nowrap;
  }
  .ruler span.major {
    height: 21px;
    padding-left: 4px;
    font: 11px var(--mono);
    color: #475c50;
    border-color: #728d7b;
  }
  i {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    z-index: 3;
    background: var(--vscode-charts-orange, #f6a34d);
    pointer-events: none;
  }
  i:before {
    content: "";
    position: absolute;
    top: 0;
    left: -4px;
    border: 5px solid transparent;
    border-top-color: var(--vscode-charts-orange, #f6a34d);
  }
  .resize {
    height: 22px;
    font-size: 12px;
    color: var(--muted);
    width: 100%;
    cursor: ns-resize;
    background: var(--muted-bg);
    touch-action: none;
  }
  .resize:after {
    content: "";
    width: 42px;
    height: 2px;
    background: var(--line);
  }
</style>
