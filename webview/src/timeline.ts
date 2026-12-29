import type { Span } from "../../src/shared/protocol";
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const length = (s: Span) => s.end - s.start;
export const ratio = (p: number, s: Span) => (p - s.start) / length(s);
export const at = (s: Span, x: number) => Math.round(s.start + length(s) * clamp(x, 0, 1));
export function viewport(start: number, width: number, total: number) {
  width = clamp(Math.round(width), 1, total);
  start = clamp(Math.round(start), 0, total - width);
  return { start, end: start + width };
}
export function zoom(s: Span, x: number, factor: number, total: number) {
  const n = length(s);
  const width = clamp(
    factor > 1
      ? Math.min(n - 1, Math.round(n / factor))
      : factor < 1
        ? Math.max(n + 1, Math.round(n / factor))
        : n,
    1,
    total,
  );
  return viewport(s.start + x * (n - width), width, total);
}
export function clock(seconds: number, ms = true) {
  const t = Math.round(1000 * seconds);
  const pair = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return (
    (t >= 3600000 ? pair(t / 3600000) + ":" : "") +
    pair(t / 60000) +
    ":" +
    pair((t / 1000) % 60) +
    (ms ? "." + String(t % 1000).padStart(3, "0") : "")
  );
}

export function ruler(view: Span, rate: number, width: number) {
  if (width <= 0) return [];
  const sample = length(view) / rate < 0.05;
  const unit = sample ? 1 : rate;
  const target = ((length(view) / unit) * 110) / width;
  const base = 10 ** Math.floor(Math.log10(target));
  const major = sample
    ? target <= 1
      ? 1
      : target <= 2
        ? 2
        : Math.ceil(target / 5) * 5
    : target > 10
      ? ([15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400].find(
          (v) => v >= target,
        ) ?? Math.ceil(target / 86400) * 86400)
      : ([1, 2, 5, 10].find((v) => v * base >= target) ?? 10) * base;
  const divisions = sample ? Math.min(5, major) : major === 60 || major === 30 ? 6 : 5;
  const step = (major * unit) / divisions;
  const ticks = [];
  for (let i = Math.ceil(view.start / step); i * step <= view.end; i++) {
    const frame = i * step;
    const label =
      i % divisions ? "" : sample ? Math.round(frame) + " smp" : clock(frame / rate, major < 1);
    ticks.push({ x: ratio(frame, view) * width, label });
  }
  return ticks;
}
export function precise(frame: number, rate: number, span: Span) {
  return length(span) / rate < 0.05 ? frame + " smp" : clock(frame / rate);
}
