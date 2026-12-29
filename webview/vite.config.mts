import { defineConfig } from "vite";
import { svelte, vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import path from "node:path";
export default defineConfig({
  plugins: [svelte({ preprocess: vitePreprocess() })],
  build: {
    outDir: "../out/webview",
    emptyOutDir: true,
    lib: {
      entry: path.resolve(import.meta.dirname, "src/main.ts"),
      formats: ["iife"],
      name: "preview",
      fileName: () => "main.js",
      cssFileName: "main",
    },
  },
});
