import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/index.ts", "src/tagging.ts"],
    format: ["esm", "cjs"],
    platform: "node",
    target: "es2020",
    dts: true,
    fixedExtension: false,
    clean: true,
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
