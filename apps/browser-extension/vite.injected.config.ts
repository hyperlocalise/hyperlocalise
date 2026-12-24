import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vite-plus";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/** The script injected into the captured page. Chrome loads it as one classic script. */
export default defineConfig({
  publicDir: false,
  build: {
    target: "chrome120",
    outDir: path.join(rootDir, "dist"),
    emptyOutDir: false,
    lib: {
      entry: path.join(rootDir, "src/capture/injected.ts"),
      formats: ["iife"],
      name: "HyperlocaliseCapture",
      fileName: () => "capture-page.js",
    },
  },
});
