import type { Span } from "./protocol";

export const wavCodecs = {
  S16: "pcm_s16le",
  S24: "pcm_s24le",
  S32: "pcm_s32le",
  F32: "pcm_f32le",
  U8: "pcm_u8",
};
export const codecs = {
  wav: wavCodecs.S16,
  flac: "flac",
  m4a: "aac",
  ogg: "libopus",
  mp3: "libmp3lame",
};
export type Format = keyof typeof codecs;
export type PCMType = keyof typeof wavCodecs;
export interface Settings {
  format: Format;
  pcm: PCMType;
  rate: number;
  channels: number;
  kbps: number;
  gain: number;
  fadeIn: number;
  fadeOut: number;
}
export type Edit = Settings & Span;
export function defaults(format: Format = "wav"): Settings {
  return { format, pcm: "S16", rate: 16000, channels: 1, kbps: 0, gain: 0, fadeIn: 0, fadeOut: 0 };
}
export function rates(format: Format) {
  return format === "ogg"
    ? [8000, 16000, 24000, 48000]
    : [8000, 16000, 22050, 24000, 32000, 44100, 48000];
}
export function bitrates(format: Format, rate: number, channels: number) {
  if (format === "wav" || format === "flac") return [];
  const values = [16, 24, 32, 48, 64, 96, 128, 192, 256, 320];
  if (format === "mp3") return values.filter((n) => (rate >= 32000 ? n >= 32 : n <= 160));
  if (format === "m4a") return values.filter((n) => n * 1000 <= 6 * rate * channels);
  return values;
}
export function output(s: Settings, source: { rate: number; channels: number }) {
  const choices = rates(s.format);
  const limited = s.format === "mp3" || s.format === "ogg" || s.format === "m4a";
  const rate = s.rate || (limited && !choices.includes(source.rate) ? 48000 : source.rate);
  const channels =
    s.channels || (s.format === "mp3" ? Math.min(source.channels, 2) : source.channels);
  return { rate, channels };
}
export function envelope(
  data: Float32Array,
  offset: number,
  channels: number,
  rate: number,
  edit: Edit,
) {
  if (!edit.gain && !edit.fadeIn && !edit.fadeOut) return;
  const gain = 10 ** (edit.gain / 20);
  const rise = (edit.fadeIn * rate) / 1000,
    fall = (edit.fadeOut * rate) / 1000;
  for (let i = 0; i < data.length; i += channels, offset++) {
    const factor =
      gain *
      (rise ? Math.min(1, (offset - edit.start) / rise) : 1) *
      (fall ? Math.min(1, (edit.end - 1 - offset) / fall) : 1);
    for (let c = 0; c < channels; c++) data[i + c] *= factor;
  }
}
