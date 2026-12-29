import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { extname } from "node:path";
import { Session } from "./session";
import type { Source } from "../shared/protocol";

export const viewType = "avioflow.audioPreview";
interface Document extends vscode.CustomDocument {
  source: Source;
}
export class PreviewProvider implements vscode.CustomReadonlyEditorProvider<Document> {
  constructor(
    private root: vscode.Uri,
    private log: vscode.OutputChannel,
  ) {}
  async openCustomDocument(uri: vscode.Uri): Promise<Document> {
    if (uri.scheme !== "file") throw Error("请打开本地文件");
    const source: Source = { file: uri.fsPath };
    const format = extname(uri.fsPath).slice(1).toLowerCase();
    if (/^(?:[su]8|[su](?:16|24|32)(?:le|be)|f(?:32|64)(?:le|be)|alaw|mulaw)$/.test(format)) {
      const rate = await vscode.window.showInputBox({
        prompt: "PCM 采样率 (Hz)",
        value: "16000",
        validateInput: (v) =>
          /^\d+$/.test(v) && +v >= 1000 && +v <= 384000 ? null : "请输入 1000–384000",
      });
      if (!rate) throw new vscode.CancellationError();
      const channels = await vscode.window.showInputBox({
        prompt: "声道数",
        value: "1",
        validateInput: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 32 ? null : "请输入 1–32"),
      });
      if (!channels) throw new vscode.CancellationError();
      source.raw = { inputFormat: format, inputChannels: +channels, inputSampleRate: +rate };
    }
    return { uri, source, dispose() {} };
  }
  async resolveCustomEditor(document: Document, panel: vscode.WebviewPanel) {
    const web = panel.webview;
    const root = vscode.Uri.joinPath(this.root, "out", "webview");
    web.options = { enableScripts: true, localResourceRoots: [root] };
    const nonce = randomBytes(16).toString("hex");
    const asset = (name: string) => web.asWebviewUri(vscode.Uri.joinPath(root, name));
    const session = new Session(document.source, panel, this.log);
    const listener = web.onDidReceiveMessage((msg) =>
      session.receive(msg).catch((err) => vscode.window.showErrorMessage(String(err))),
    );
    const visibility = panel.onDidChangeViewState(() => session.visibility());
    panel.onDidDispose(() => {
      listener.dispose();
      visibility.dispose();
      session.dispose();
    });
    web.html = `<!doctype html><html lang="zh-CN"><head>
      <meta charset="UTF-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${web.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
      <link href="${asset("main.css")}" rel="stylesheet">
    </head><body><div id="app"></div><script nonce="${nonce}" src="${asset("main.js")}"></script></body></html>`;
  }
}
