# Avioflow Audio Preview

在 VS Code 桌面版中查看波形、Mel 频谱和音频元数据，试听并导出整段音频或选区。

![波形与频谱](resources/preview.webp)

通过命令面板运行 **Avioflow: Open Audio File**。如果文件已由其他播放器打开，使用 **Reopen Editor With… → Avioflow Audio Preview**。视频文件可从资源管理器右键菜单选择 **Preview Audio Track**。

默认打开「元信息」标签页，显示完整路径和四行两列的元数据表格。切换到「音频处理」可试听和导出。样本格式显示解码器的输出类型。多音轨文件可在表格下方选择音轨。

| 操作 | 功能 |
|---|---|
| 空格 | 播放或暂停 |
| 单击、拖动播放线 | 定位 |
| 拖动波形、拖动选区边界 | 创建或调整选区 |
| 拖动选区内部 | 平移选区，保持时长 |
| Ctrl / ⌘ 拖动 | 在选区内重新选择 |
| Esc / L | 清除选区 / 切换循环 |
| ch-0 / ch-1 | 第一个和第二个声道，立体声通常为左、右声道 |
| 静音 | 关闭当前声道的声音，再次点击恢复 |
| 滚轮、+、− | 缩放时间轴 |
| Shift 拖动、中键拖动 | 平移视口 |
| Z | 适应选区 |
| 0 | 恢复 1× 缩放，显示全部 |
| 工具栏顺时针箭头 | 停止播放并回到开头，清除选区，恢复音量、静音、循环、视图和处理参数 |
| 方向键左右，配合 Shift | 跳转 1 秒或 5 秒 |
| Home / End | 文件开头 / 结尾 |
| F | 切换波形、频谱和组合视图 |
| 拖动轨道底部横线 | 调整高度，双击恢复 |
| 导出按钮 | 将选区或完整音轨另存为音频文件 |

频谱使用 Mel 刻度，从 0 Hz 到采样率的一半。FFT 长度 1024，步长 128，增益 10 dB，动态范围 80 dB。组合视图中每个声道的波形和频谱共享时间轴与选区。放大后时间轴依次显示秒、毫秒和采样帧编号。

底栏统计当前视口的峰值、均方根和满幅采样点。音频按需解码，长音频初始显示前 120 秒。

## 音频处理

默认输出为 16 kHz 单声道 WAV（PCM S16）。点击「重置参数」恢复处理参数。

拖动波形或频谱选择片段，也可以在处理范围中选择整段音频。选择输出格式、采样率和声道。WAV 可选 U8、S16、S24、S32 或 F32。MP3、M4A/AAC 和 OGG/Opus 可设置码率。FLAC 使用无损压缩。可用格式由当前编码器决定。

展开「编辑设置」调整增益、淡入及淡出时长。试听播放处理后的 PCM，导出时再编码。播放音量和静音不会写入文件。点击「导出」另存为新文件。

## 本地构建

使用 Node.js 22 或更高版本和 tar。构建脚本按 `package.json` 的 `avioflowVersion` 从 [avioflow Releases](https://github.com/lxp3/avioflow/releases) 下载当前平台的 Node-API 运行包，校验 SHA-256 后解压到 `out/node_modules`。

```sh
npm ci
npm run build
npm test
node benchmarks/preview.cjs /path/to/audio.wav
npm run package
```

使用 F5 调试。VSIX 包含当前平台的原生模块和 JavaScript 接口，安装后可离线使用。

本地联调时，在主库根目录运行 `node nodejs/scripts/package-runtime.mjs`，再在插件目录执行以下命令。

```sh
export AVIOFLOW_RELEASE_DIR=../avioflow/build-nodejs/release
npm run build
npm test
```

插件 CI 直接使用已发布的运行包。升级依赖时，先发布主库的 `v<版本>-node` 标签，再更新插件的 `avioflowVersion`。
