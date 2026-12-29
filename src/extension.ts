import * as vscode from "vscode";
import { PreviewProvider, viewType } from "./editor/provider";

export function activate(context: vscode.ExtensionContext) {
  const log = vscode.window.createOutputChannel("Avioflow");
  const open = async (uri?: vscode.Uri) => {
    const file =
      uri ??
      (await vscode.window.showOpenDialog({ canSelectMany: false, title: "打开音频或视频" }))?.[0];
    if (file) await vscode.commands.executeCommand("vscode.openWith", file, viewType);
  };
  context.subscriptions.push(
    log,
    vscode.window.registerCustomEditorProvider(
      viewType,
      new PreviewProvider(context.extensionUri, log),
      {
        supportsMultipleEditorsPerDocument: true,
        webviewOptions: { retainContextWhenHidden: true },
      },
    ),
    vscode.commands.registerCommand("avioflow.openAudioFile", open),
    vscode.commands.registerCommand("avioflow.openTrack", open),
  );
}
