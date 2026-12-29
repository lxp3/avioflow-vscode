import type { Edit, Format, PCMType } from "./processing";
export interface Span {
  start: number;
  end: number;
}
export type Mode = "wave" | "spectrum" | "both";
export interface Info {
  name: string;
  path: string;
  size: number;
  bitRate: number;
  sampleFormat: string;
  container: string;
  codec: string;
  rate: number;
  channels: number;
  frames: number;
  index: number;
  tracks: { index: number; label: string }[];
  formats: Format[];
  pcm: PCMType[];
  openMs: number;
}
export interface View extends Span {
  type: "view";
  id: number;
  width: number;
  height?: number;
  mode: Mode;
}
export type Request =
  | { type: "ready"; index?: number }
  | View
  | ({ type: "read"; id: number; edit?: Edit } & Span)
  | ({ type: "export" } & Edit)
  | { type: "cancel" };
export interface Graph {
  frames: number;
  stats?: { peak: number; rms: number; clipped: number };
  width: number;
  peaks: Float32Array;
  spectrum?: Uint8ClampedArray;
  height: number;
}
export type Reply =
  | {
      type: "tile";
      id: number;
      channel: number;
      x: number;
      pixels: Uint8ClampedArray;
      height: number;
      width: number;
    }
  | { type: "info"; info: Info }
  | { type: "graph"; id: number; graph: Graph; progress: number }
  | { type: "audio"; id: number; samples: Float32Array; start: number; end: number }
  | { type: "progress"; fraction: number }
  | { type: "error"; message: string; fatal?: boolean; exporting?: boolean };
export interface Source {
  file: string;
  raw?: { inputFormat: string; inputSampleRate: number; inputChannels: number };
}
export type Work =
  Exclude<Request, { type: "export" }> | (Extract<Request, { type: "export" }> & { path: string });
