import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { avioflowVersion: version } = require("../package.json");
const host = process.platform + "-" + process.arch;
const target = process.env.AVIOFLOW_TARGET || host;
if (target !== host && !(host === "darwin-x64" && target === "darwin-arm64"))
  throw Error(`Cannot stage ${target} on ${host}`);
const archive = `avioflow-node-v${version}-${target}.tar.gz`;
const base = `https://github.com/lxp3/avioflow/releases/download/v${version}-node`;
const local = process.env.AVIOFLOW_RELEASE_DIR;

async function asset(name) {
  if (local) return readFile(path.join(local, name));
  const response = await fetch(base + "/" + name, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error(`GET ${base}/${name}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const [data, checksum] = await Promise.all([asset(archive), asset(archive + ".sha256")]);
const digest = createHash("sha256").update(data).digest("hex");
if (checksum.toString().trim() !== digest + "  " + archive)
  throw Error("SHA-256 mismatch for " + archive);

const modules = path.resolve("out/node_modules");
await rm("out", { recursive: true, force: true });
await mkdir(modules, { recursive: true });
execFileSync("tar", ["-xzf", "-"], { cwd: modules, input: data });
for (const name of ["avioflow", "@lxp3/" + target]) {
  const meta = require(path.join(modules, name, "package.json"));
  if (meta.name !== name || meta.version !== version)
    throw Error(`Expected ${name}@${version} in ${archive}`);
}
if (target === host) {
  delete process.env.AVIOFLOW_BINDINGS_PATH;
  const av = createRequire(path.resolve("out/extension.js"))("avioflow");
  if (!av.AudioDecoder || !av.capabilities("decoders").pcm_s16le)
    throw Error("Invalid Node runtime for " + target);
} else {
  const binary = path.join(modules, "@lxp3", target, "avioflow.node");
  execFileSync("lipo", [binary, "-verify_arch", "arm64"]);
  execFileSync("codesign", ["--verify", binary]);
}
console.log("Verified", archive, digest);
