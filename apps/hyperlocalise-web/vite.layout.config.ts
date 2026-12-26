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
import config from "./vite.config";

// Focused real-browser regressions; opt in so ordinary unit tests do not
// require a Playwright browser installation.
export default defineConfig({
  ...config,
  test: {
    ...config.test,
    include: ["src/components/ui/layout/*.browser.tsx", "src/lib/visual-context/*.browser.ts"],
  },
});
