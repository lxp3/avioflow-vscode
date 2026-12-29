import type { Request, Span } from "../../src/shared/protocol";
type Saved = { file: string; position: number; view: Span; index: number };
declare function acquireVsCodeApi(): {
  postMessage(m: Request): void;
  getState(): Saved | undefined;
  setState(s: Saved): void;
};
export const host = acquireVsCodeApi();
export function send(m: Request) {
  host.postMessage(m);
}
