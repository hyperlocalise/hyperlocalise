import { defineConfig } from "vite-plus";

const shared = { platform: "neutral", target: "es2020" } as const;

export default defineConfig({
  pack: [
    {
      ...shared,
      entry: ["src/index.ts"],
      format: ["esm", "cjs"],
      dts: true,
      clean: true,
    },
    // One script without npm, for a script tag or a browser extension.
    {
      ...shared,
      entry: { "live-preview": "src/index.ts" },
      format: "iife",
      globalName: "HyperlocaliseLivePreview",
      outputOptions: { entryFileNames: "[name].global.js" },
      dts: false,
      minify: true,
      clean: false,
    },
  ],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
