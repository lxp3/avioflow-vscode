<script lang="ts">
  import { onMount, untrack } from "svelte";
  import Metadata from "./components/Metadata.svelte";
  import Toolbar from "./components/Toolbar.svelte";
  import Timeline from "./components/Timeline.svelte";
  import { Preview } from "./state.svelte";
  import Tools from "./components/Tools.svelte";
  import { host } from "./bridge";
  import { clock, length, viewport } from "./timeline";
  import "./globals.css";
  const preview = new Preview();
  const tabs = ["元信息", "音频处理"];
  let tab = $state(0);
  function reset() {
    tab = 0;
    preview.reset();
  }
  function switchTab(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    tab = e.key === "Home" ? 0 : e.key === "End" ? 1 : 1 - tab;
    document.getElementById("tab-" + tab)?.focus();
  }
  function db(v: number) {
    return v > 0 ? (20 * Math.log10(v)).toFixed(1) : "−∞";
  }
  let p = $derived(preview.player);

  $effect(() => preview.request());
  $effect(() => {
    const frame = p?.position;
    if (p?.playing && frame !== undefined)
      untrack(() => {
        if (frame >= preview.view.end || frame < preview.view.start)
          preview.view = viewport(frame, length(preview.view), p!.info.frames);
      });
  });
  onMount(() => {
    const visibility = () => {
      if (document.hidden) {
        preview.save();
        preview.release();
      } else preview.ready(host.getState()?.index);
    };
    const message = (e: MessageEvent) => {
      if (!document.hidden) preview.receive(e.data);
    };
    window.addEventListener("message", message);
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return () => {
      preview.save();
      preview.release();
      window.removeEventListener("message", message);
      document.removeEventListener("visibilitychange", visibility);
    };
  });
</script>

<svelte:window bind:devicePixelRatio={preview.dpr} onkeydown={(e) => preview.keys(e)} />
{#if preview.error}
  <div class="notice">{preview.error}<button onclick={() => preview.ready()}>重试</button></div>
{/if}
{#if p}
  {@const info = p.info}
  {@const stats = preview.graph?.stats}
  <div class="summary card">
    <div class="title">
      <h1>{info.name}</h1>
      <small>读取 {info.openMs} ms</small>
      <div role="tablist" aria-label="音频信息与处理">
        {#each tabs as label, i}
          <button
            role="tab"
            id={"tab-" + i}
            aria-controls={"panel-" + i}
            aria-selected={tab === i}
            tabindex={tab === i ? 0 : -1}
            onclick={() => (tab = i)}
            onkeydown={switchTab}
          >
            {label}
          </button>
        {/each}
      </div>
    </div>
    <div class="path">{info.path}</div>
    <div id="panel-0" role="tabpanel" aria-labelledby="tab-0" hidden={tab !== 0}>
      <Metadata {info} {preview} />
    </div>
    <div id="panel-1" role="tabpanel" aria-labelledby="tab-1" hidden={tab !== 1}>
      {#key p}<Tools {preview} />{/key}
    </div>
  </div>
  <main class="card">
    <Toolbar {preview} {reset} />
    <Timeline {preview} />
    <footer>
      {#if stats}可视区 · 峰值 {db(stats.peak)} dBFS · RMS {db(stats.rms)} dBFS · 满幅 {stats.clipped}
        点{/if}
      <div class="spacer"></div>
      {#if preview.progress < 1}绘制 {Math.floor(preview.progress * 100)}%{:else}{clock(
          preview.view.start / info.rate,
        )} – {clock(preview.view.end / info.rate)}{/if}
    </footer>
  </main>
{:else if !preview.error}
  <div class="notice">正在读取音频…</div>
{/if}

<style>
  .card {
    background: white;
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 8px 28px #1f412d0f;
    overflow: hidden;
  }
  .summary {
    padding: 16px 20px 20px;
    margin-bottom: 14px;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .title small {
    margin-left: auto;
    white-space: nowrap;
    padding: 4px 9px;
    background: var(--muted-bg);
    border-radius: 20px;
    color: var(--muted);
  }
  h1 {
    margin: 0;
    font: 700 20px/1.3 system-ui;
    overflow-wrap: anywhere;
  }
  .path {
    font-size: 12px;
    overflow-wrap: anywhere;
    color: var(--muted);
    margin-top: 4px;
    user-select: text;
  }
  [role="tablist"] {
    display: flex;
    flex: none;
    background: var(--muted-bg);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 3px;
    gap: 2px;
  }
  [role="tab"] {
    padding: 0 19px;
    color: var(--muted);
    font-weight: 600;
  }
  [aria-selected="true"] {
    background: var(--accent);
    color: white;
    border-radius: 5px;
  }
  [role="tabpanel"] {
    width: min(100%, max(540px, 50% - 12px));
    margin-top: 14px;
  }
  @media (max-width: 620px) {
    .title {
      flex-wrap: wrap;
      gap: 8px;
    }
    [role="tablist"] {
      order: -1;
      width: 100%;
    }
    [role="tab"] {
      flex: 1;
    }
    .summary {
      padding: 12px;
    }
  }
</style>
