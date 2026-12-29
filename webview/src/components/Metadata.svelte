<script lang="ts">
  import type { Info } from "../../../src/shared/protocol";
  import type { Preview } from "../state.svelte";
  let { info, preview }: { info: Info; preview: Preview } = $props();
  function size(bytes: number) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(3) + " KB";
    return (bytes / 1048576).toFixed(3) + " MB";
  }
  const rows = $derived([
    [
      ["文件大小", "file size", size(info.size)],
      ["容器", "container", info.container],
    ],
    [
      ["通道数", "channels", String(info.channels)],
      ["编码", "codec", info.codec],
    ],
    [
      ["采样率", "sample rate", info.rate.toLocaleString() + " Hz"],
      ["样本格式", "sample format", info.sampleFormat],
    ],
    [
      ["时长", "duration", (info.frames / info.rate).toFixed(3) + " 秒"],
      ["码率", "bit rate", info.bitRate > 0 ? Math.round(info.bitRate / 1000) + " kbps" : "—"],
    ],
  ]);
</script>

<section aria-label="文件信息">
  <table aria-label="音频元数据">
    <tbody>
      {#each rows as row}
        <tr>
          {#each row as [label, en, value]}
            <td><div><span>{label} <small>({en})</small></span><strong>{value}</strong></div></td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
  {#if info.tracks.length > 1}
    <label>
      音轨<select value={info.index} onchange={(e) => preview.ready(+e.currentTarget.value)}>
        {#each info.tracks as t}<option value={t.index}>{t.label}</option>{/each}
      </select>
    </label>
  {/if}
</section>

<style>
  section {
    min-width: 0;
  }
  table {
    table-layout: fixed;
    width: 100%;
    border-spacing: 0;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--muted-bg);
    font-size: 12px;
    user-select: text;
    overflow: hidden;
  }
  td {
    width: 50%;
    padding: 10px 13px;
  }
  td + td {
    border-left: 1px solid var(--line);
  }
  tr + tr td {
    border-top: 1px solid color-mix(in srgb, var(--line) 58%, transparent);
  }
  td div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    line-height: 17px;
  }
  span {
    font-weight: 700;
    white-space: nowrap;
  }
  small {
    font-size: 11px;
    color: var(--muted);
  }
  strong {
    font: 650 13px/17px system-ui;
    text-align: right;
    overflow-wrap: anywhere;
    color: var(--text);
  }
  label {
    margin-top: 6px;
  }
  @media (max-width: 620px) {
    small {
      display: none;
    }
    td {
      padding: 2px 6px;
    }
  }
  @media (max-width: 365px) {
    td div {
      display: grid;
      gap: 0;
    }
    strong {
      text-align: left;
    }
  }
</style>
