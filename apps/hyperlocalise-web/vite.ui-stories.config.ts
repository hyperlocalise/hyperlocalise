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
import path from "node:path";
import { fileURLToPath } from "node:url";

import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/** The ways every design system story is rendered. `.storybook/preview.tsx` reads these values. */
const MODES = [
  { name: "light", direction: "ltr", theme: "light" },
  { name: "dark", direction: "ltr", theme: "dark" },
  { name: "rtl", direction: "rtl", theme: "light" },
] as const;

// Runs the components/ui stories in Chromium, once per mode, and fails on accessibility
// violations. `vite.storybook.config.ts` runs every story in the app once, without failing on them.
export default defineConfig({
  // A dependency found halfway through a run reloads the page and fails every test on it. The
  // cached list misses any that came with a new import, so scan the stories on each run.
  optimizeDeps: { force: true },
  resolve: {
    // A top-level "@" alias would be merged ahead of the mock aliases in .storybook/main.ts.
    tsconfigPaths: true,
  },
  test: {
    projects: MODES.map((mode) => ({
      extends: true as const,
      plugins: [storybookTest({ configDir: path.join(rootDir, ".storybook") })],
      test: {
        name: mode.name,
        // One page per worker instead of one per file: five times faster, and Storybook already
        // cleans up between stories.
        isolate: false,
        // The longest stories open every kind of file or hold a whole conversation.
        testTimeout: 60_000,
        env: {
          VITE_STORYBOOK_A11Y_TEST: "error",
          VITE_STORYBOOK_DIRECTION: mode.direction,
          VITE_STORYBOOK_THEME: mode.theme,
        },
        browser: {
          enabled: true,
          headless: true,
          provider: playwright({
            launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
          }),
          instances: [{ browser: "chromium" as const }],
        },
      },
    })),
  },
});
