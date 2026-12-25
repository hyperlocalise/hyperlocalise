/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    // One output file per source file, so an app loads only the components it imports and each
    // file keeps its own "use client" line.
    entry: ["src/**/*.{ts,tsx}", "!src/**/*.{test,stories}.{ts,tsx}"],
    unbundle: true,
    format: ["esm"],
    platform: "neutral",
    target: "es2022",
    dts: true,
    clean: true,
    copy: ["src/theme.css", "src/base.css"],
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
