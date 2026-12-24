import path from "node:path";
import { fileURLToPath } from "node:url";

import preact from "@preact/preset-vite";
import { defineConfig } from "vite-plus";

import { publicApiUrlForMode } from "./vite/api-url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(rootDir, "src");

/** The background worker, the popup and the review page. `vite.injected.config.ts` builds the rest. */
export default defineConfig(({ mode }) => ({
  fmt: {
    ignorePatterns: ["dist/**", "pnpm-lock.yaml"],
  },
  lint: {
    ignorePatterns: ["dist/**", "pnpm-lock.yaml", "scripts/**"],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    root: rootDir,
    environment: "jsdom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
  root: srcDir,
  publicDir: path.join(rootDir, "public"),
  define: {
    HYPERLOCALISE_PUBLIC_API_URL: JSON.stringify(publicApiUrlForMode(mode)),
  },
  plugins: [preact()],
  build: {
    target: "chrome120",
    modulePreload: false,
    outDir: path.join(rootDir, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: path.join(srcDir, "popup.html"),
        live: path.join(srcDir, "live.html"),
        review: path.join(srcDir, "review.html"),
        background: path.join(srcDir, "background/index.ts"),
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
}));
