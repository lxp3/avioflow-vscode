import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(import.meta.url);
const target = process.env.AVIOFLOW_TARGET || process.platform + "-" + process.arch;
const vsce = path.join(path.dirname(require.resolve("@vscode/vsce/package.json")), "vsce");
execFileSync(
  process.execPath,
  [
    vsce,
    "package",
    "--no-dependencies",
    "--target",
    target,
    "--out",
    "avioflow-" + target + ".vsix",
  ],
  { stdio: "inherit" },
);
