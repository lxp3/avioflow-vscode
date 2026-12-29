import * as vscode from "vscode";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { dirname, join, parse, resolve } from "node:path";
import { rename, rm, stat } from "node:fs/promises";
import type { Reply, Request, Source, Work } from "../shared/protocol";

export class Session {
  private worker?: Worker;
  private disposed = false;
  private saving = false;
  private formats: string[] = [];
  constructor(
    private source: Source,
    private panel: vscode.WebviewPanel,
    private log: vscode.OutputChannel,
  ) {}
  private send(r: Reply) {
    if (!this.disposed) void this.panel.webview.postMessage(r);
  }
  private start() {
    const worker = new Worker(join(__dirname, "../audio/worker.js"), { workerData: this.source });
    const start = Date.now();
    worker.on("message", (reply: Reply) => {
      if (worker !== this.worker) return;
      if (reply.type === "info") {
        this.formats = reply.info.formats;
        this.log.appendLine(
          "Audio ready " +
            (Date.now() - start) +
            " ms, " +
            reply.info.codec +
            " " +
            reply.info.rate +
            " Hz",
        );
      }
      if (reply.type === "error" && reply.exporting) return;
      if (reply.type === "graph" && reply.progress === 1) {
        const { width, height, spectrum } = reply.graph;
        this.log.appendLine(
          "Graph " + width + " columns" + (spectrum ? ", spectrum " + height + " rows" : ""),
        );
      }
      if (reply.type !== "progress") this.send(reply);
    });
    worker.on("error", (err) => {
      if (worker !== this.worker) return;
      this.log.appendLine(String(err));
      this.worker = undefined;
      this.send({ type: "error", fatal: true, message: err.message });
    });
    return worker;
  }
  async receive(r: Request) {
    if (this.disposed || !r) return;
    if (r.type === "export") {
      if (!this.worker || this.saving || !this.formats.includes(r.format)) return;
      this.saving = true;
      try {
        await this.save(this.worker, r);
      } finally {
        this.saving = false;
        this.visibility();
      }
    } else if (r.type === "ready" || r.type === "view" || r.type === "read") {
      if (r.type === "ready" && !this.worker) this.worker = this.start();
      this.worker?.postMessage(r);
    }
  }
  private async save(w: Worker, r: Extract<Request, { type: "export" }>) {
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(
        join(dirname(this.source.file), parse(this.source.file).name + "-clip." + r.format),
      ),
      filters: { Audio: [r.format] },
    });
    if (!target || this.disposed) return;
    if (target.scheme !== "file" || !target.fsPath.toLowerCase().endsWith("." + r.format))
      throw Error("请选择本地 ." + r.format + " 文件");
    const original = await stat(this.source.file);
    const previous = await stat(target.fsPath).catch(() => null);
    if (
      resolve(target.fsPath) === resolve(this.source.file) ||
      (previous && previous.dev === original.dev && previous.ino === original.ino)
    )
      throw Error("请使用不同的输出文件名");
    const path = join(dirname(target.fsPath), "." + randomUUID() + "." + r.format);
    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "导出音频", cancellable: true },
        (progress, token) =>
          new Promise<void>((done, fail) => {
            let last = 0;
            const cancel = token.onCancellationRequested(() => w.postMessage({ type: "cancel" }));
            function finish(error?: Error) {
              cancel.dispose();
              w.off("message", message);
              w.off("exit", exit);
              if (error) fail(error);
              else done();
            }
            function exit() {
              finish(new Error("导出已中止"));
            }
            function message(m: Reply) {
              if (m.type === "error" && m.exporting) finish(new Error(m.message));
              if (m.type === "progress") {
                progress.report({ increment: 100 * (m.fraction - last) });
                last = m.fraction;
                if (last === 1)
                  finish(
                    token.isCancellationRequested ? new vscode.CancellationError() : undefined,
                  );
              }
            }
            if (this.disposed || w !== this.worker) return exit();
            w.on("message", message);
            w.once("exit", exit);
            w.postMessage({ ...r, path } satisfies Work);
          }),
      );
      await rename(path, target.fsPath);
    } finally {
      await rm(path, { force: true });
    }
  }
  visibility() {
    if (!this.panel.visible && !this.saving) this.stop();
  }
  private stop() {
    void this.worker?.terminate();
    this.worker = undefined;
  }
  dispose() {
    this.disposed = true;
    this.stop();
  }
}
