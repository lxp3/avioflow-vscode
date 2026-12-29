<script lang="ts">
  import { defaults, output, bitrates, rates, type Edit } from "../../../src/shared/processing";
  import type { Preview } from "../state.svelte";
  import { send } from "../bridge";
  let { preview }: { preview: Preview } = $props();
  const p = $derived(preview.player!);
  const info = $derived(p.info);
  const initial = () => (info.formats.includes("wav") ? defaults() : defaults(info.formats[0]));
  let settings = $state(initial());
  let selected = $state(false);
  let expanded = $state(false);
  const range = $derived((selected && preview.selection) || { start: 0, end: info.frames });
  const target = $derived(output(settings, info));
  const choices = $derived(bitrates(settings.format, target.rate, target.channels));
  const duration = $derived((1000 * (range.end - range.start)) / info.rate);
  const valid = $derived(
    Number.isFinite(settings.gain) &&
      Math.abs(settings.gain) <= 60 &&
      settings.gain <= 24 &&
      [settings.fadeIn, settings.fadeOut].every(
        (t) => Number.isFinite(t) && t >= 0 && t <= duration,
      ),
  );
  const edit: Edit = $derived({ ...settings, ...range });
  $effect(() => {
    selected = !!preview.selection;
  });
  $effect(() => {
    if (!rates(settings.format).includes(settings.rate)) settings.rate = 0;
    if (!choices.includes(settings.kbps)) settings.kbps = 0;
  });
  function audition() {
    if (p.editing) return p.pause();
    p.position = range.start;
    p.play({ ...range }, { ...edit });
  }
</script>

{#if info.formats.length}
  <section aria-label="音频处理">
    <div class="actions">
      <strong>处理范围</strong>
      <select aria-label="处理范围" bind:value={selected}>
        <option value={false}>整段音频</option>
        {#if preview.selection}<option value={true}>当前选区</option>{/if}
      </select>
      <div class="spacer"></div>
      <button
        onclick={() => {
          p.pause();
          settings = initial();
          selected = !!preview.selection;
        }}
      >
        重置参数
      </button>
    </div>
    <div class="fields">
      <label>
        输出格式<select bind:value={settings.format}>
          {#each info.formats as f}<option value={f}>
              {f === "ogg" ? "OGG / Opus" : f === "m4a" ? "M4A / AAC" : f.toUpperCase()}
            </option>{/each}
        </select>
      </label>
      <label>
        采样率<select bind:value={settings.rate}>
          <option value={0}>自动 · {output({ ...settings, rate: 0 }, info).rate} Hz</option>
          {#each rates(settings.format) as r}<option value={r}>{r} Hz</option>{/each}
        </select>
      </label>
      <label>
        声道<select bind:value={settings.channels}>
          <option value={0}>自动 · {output({ ...settings, channels: 0 }, info).channels} ch</option>
          <option value={1}>单声道</option><option value={2}>双声道</option>
        </select>
      </label>
      {#if settings.format === "wav"}
        <label>
          样本格式<select bind:value={settings.pcm}>
            {#each info.pcm as pcm}<option>{pcm}</option>{/each}
          </select>
        </label>
      {:else if choices.length}
        <label>
          码率<select bind:value={settings.kbps}>
            <option value={0}>自动</option>
            {#each choices as n}<option value={n}>{n} kbps</option>{/each}
          </select>
        </label>
      {/if}
    </div>
    {#if expanded}
      <div class="fields edits">
        <label>
          增益 dB<input type="number" min="-60" max="24" step="0.5" bind:value={settings.gain} />
        </label>
        <label>
          淡入 ms<input type="number" min="0" max={duration} bind:value={settings.fadeIn} />
        </label>
        <label>
          淡出 ms<input type="number" min="0" max={duration} bind:value={settings.fadeOut} />
        </label>
      </div>
    {/if}
    {#if !valid}<small>增益范围 −60 至 +24 dB，淡入与淡出时长不能超过处理范围。</small>{/if}
    <div class="actions">
      <button aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
        编辑设置 {expanded ? "▴" : "▾"}
      </button>
      <span>{(duration / 1000).toFixed(3)} s</span>
      <div class="spacer"></div>
      <button disabled={!valid && !p.editing} onclick={audition}>
        {p.editing ? "停止试听" : "试听"}
      </button>
      <button class="primary" disabled={!valid} onclick={() => send({ type: "export", ...edit })}>
        导出…
      </button>
    </div>
  </section>
{:else}
  当前没有可用的音频编码器。
{/if}

<style>
  section {
    display: grid;
    gap: 8px;
    font-size: 14px;
  }
  .actions {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
  }
  strong {
    font-size: 14px;
    margin-right: 8px;
  }
  span {
    color: var(--muted);
    font: 11px var(--mono);
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
  }
  label {
    display: grid;
    grid-template-columns: 60px minmax(0, 1fr);
    color: var(--muted);
  }
  select,
  input {
    color: var(--text);
    width: 100%;
    min-width: 0;
  }
  .actions select {
    width: auto;
    max-width: 100%;
  }
  .edits {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .edits label {
    display: flex;
    flex-direction: column;
    align-items: start;
  }
  small {
    color: #bc3636;
  }
  @media (max-width: 610px) {
    .fields {
      gap: 8px;
    }
    label {
      grid-template-columns: auto;
    }
  }
</style>
