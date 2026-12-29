// Interleaved (min,max) pairs, one per pixel and channel.
export function accumulate(
  peaks: Float32Array,
  samples: Float32Array,
  channels: number,
  offset: number,
  length: number,
) {
  const width = peaks.length / (2 * channels);
  for (let i = 0; i < samples.length; i += channels) {
    const frame = offset + i / channels;
    const bin = Math.floor((frame * width) / length);
    const first = frame === 0 || Math.floor(((frame - 1) * width) / length) !== bin;
    const base = bin * channels * 2;
    for (let c = 0; c < channels; c++) {
      const j = base + 2 * c,
        v = samples[i + c];
      if (first || v < peaks[j]) peaks[j] = v;
      if (first || v > peaks[j + 1]) peaks[j + 1] = v;
    }
  }
}
